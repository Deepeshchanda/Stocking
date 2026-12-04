// Runs every example query in example_queries.sql against the stockking_lh SQL endpoint and reports
// row counts, errors and a sample row, so the agent's examples are proven against real data.
// Needs: `az login` with access to the workspace. Run from the repo root:
//   node data-agent/verify-queries.cjs            (summary)
//   node data-agent/verify-queries.cjs --rows     (also print every row)
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const { Connection, Request } = require(require.resolve('tedious', { paths: [path.join(__dirname, '..')] }));

// stockking_lh SQL analytics endpoint in the "Data Agent 001" workspace (Deepesh folder).
const SERVER = '7xiyx2ruvtrevnbbnt5c7t7sim-akmiuxspeytuppe2yyhxpf34ve.datawarehouse.fabric.microsoft.com';
const DATABASE = 'stockking_lh';
const showRows = process.argv.includes('--rows');

const text = fs.readFileSync(path.join(__dirname, 'example_queries.sql'), 'utf8');
const pairs = [];
for (const block of text.split(';;')) {
  const m = block.match(/--\s*Q:\s*(.+)\r?\n([\s\S]+)/);
  if (m) pairs.push({ question: m[1].trim(), sql: m[2].trim() });
}

const token = execSync('az account get-access-token --resource https://database.windows.net --query accessToken -o tsv')
  .toString()
  .trim();
const conn = new Connection({
  server: SERVER,
  authentication: { type: 'azure-active-directory-access-token', options: { token } },
  options: { database: DATABASE, encrypt: true, port: 1433, requestTimeout: 120000 },
});

const run = (sql) =>
  new Promise((resolve) => {
    const rows = [];
    const req = new Request(sql, (err) => resolve({ err, rows }));
    req.on('row', (cols) => rows.push(Object.fromEntries(cols.map((c) => [c.metadata.colName, c.value]))));
    conn.execSql(req);
  });

const fmt = (row) => JSON.stringify(row, (k, v) => (v instanceof Date ? v.toISOString() : v));

conn.on('connect', async (err) => {
  if (err) {
    console.error(`Could not connect to ${SERVER}: ${err.message}`);
    process.exit(1);
  }
  let failed = 0;
  let empty = 0;
  for (const [i, p] of pairs.entries()) {
    const { err: e, rows } = await run(p.sql);
    const tag = e ? 'ERROR' : rows.length ? 'OK   ' : 'EMPTY';
    if (e) failed += 1;
    else if (!rows.length) empty += 1;
    console.log(`${String(i + 1).padStart(2)}. [${tag}] ${p.question}  (${e ? e.message : `${rows.length} rows`})`);
    if (!e && rows.length) {
      for (const row of showRows ? rows : rows.slice(0, 1)) console.log(`      ${fmt(row).slice(0, showRows ? 4000 : 300)}`);
    }
  }
  console.log(`\n${pairs.length} queries: ${pairs.length - failed - empty} returned rows, ${empty} empty, ${failed} errors.`);
  conn.close();
  process.exitCode = failed ? 1 : 0;
});
conn.connect();
