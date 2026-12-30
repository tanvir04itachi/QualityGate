/**
 * NFR-13: the one place the application reads the time for expiry, limits and recorded moments.
 * Tests replace `now` to cross a deadline without waiting or editing stored dates.
 */
export const clock = {
  now: () => Date.now(),
  date: () => new Date(clock.now()),
};
