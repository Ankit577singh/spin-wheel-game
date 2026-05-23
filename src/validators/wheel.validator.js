const { z } = require("zod");

/**
 * Validation rules for creating a Spin Wheel.
 */
const createWheelSchema = z.object({
  entryFee: z
    .number({ required_error: "Entry fee is required" })
    .positive({ message: "Entry fee must be a positive number" })
    .max(1000000, { message: "Entry fee cannot exceed 1,000,000" }),
});

module.exports = {
  createWheelSchema,
};
