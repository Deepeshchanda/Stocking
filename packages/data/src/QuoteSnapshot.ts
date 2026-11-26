//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import {
  boolean,
  date,
  entity,
  int,
  role,
  text,
  uuid,
} from '@microsoft/rayfin-core';

/**
 * The result of one refresh for one ticker. Prices are whole cents so no
 * decimal rounding is involved. Owner-only access, enforced server side.
 */
@entity()
@role('authenticated', '*', {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
export class QuoteSnapshot {
  @uuid() id!: string;
  @text({ min: 1, max: 24 }) symbol!: string;
  @int() priceCents!: number;
  @int() prevCloseCents!: number;
  @int() high20Cents!: number;
  @boolean({ default: false }) breakout!: boolean;
  @date() asOf!: Date;
  @text({ max: 200 }) owner_id!: string;
}
