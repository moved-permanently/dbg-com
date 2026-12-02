/**
 * The Eurex product list plan's target (order 161): www.eurex.com's productlist.csv into the
 * product search's Eurex rows. Built in this order after the connector interface.
 */
import { ApiError } from '../api/errors.js';

// eslint-disable-next-line import/prefer-default-export
export async function writeEurexProducts() {
  throw new ApiError(501, 'not-built', 'the eurex-products target is not built yet');
}
