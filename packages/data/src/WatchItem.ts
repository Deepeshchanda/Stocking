//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import { date, entity, role, text, uuid } from '@microsoft/rayfin-core';

/** A ticker the signed-in user watches. Owner-only access, enforced server side. */
@entity()
@role('authenticated', '*', {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
export class WatchItem {
  @uuid() id!: string;
  @text({ min: 1, max: 24 }) symbol!: string;
  @date() createdAt!: Date;
  @text({ max: 200 }) owner_id!: string;
}
