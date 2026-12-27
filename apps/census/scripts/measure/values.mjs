// The two values a dimension takes when it holds only a reason.

/** A dimension with nothing to measure, or that this run did not measure, and why. */
export const notApplicable = (dimension, reason) => ({
  dimension,
  state: 'not-applicable',
  reason,
});

export const unmeasured = (dimension, reason) => ({
  dimension,
  state: 'unmeasured',
  reason,
});
