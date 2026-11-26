//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import { QuoteSnapshot } from './QuoteSnapshot.js';
import { WatchItem } from './WatchItem.js';
import type { UniversalAppSchema } from '@rayfin-app/shared';

/**
 * The app's Rayfin data schema. Keep `UniversalAppSchema` in
 * `@rayfin-app/shared` in step with `schema` below.
 */
export type { UniversalAppSchema };
export { QuoteSnapshot, WatchItem };

export const schema = [WatchItem, QuoteSnapshot];
