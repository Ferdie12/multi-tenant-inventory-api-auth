import Joi from "joi";

const MAX_PASSWORD_CODE_POINTS = 128;
const MIN_NEW_PASSWORD_CODE_POINTS = 9;

function passwordCodePointLength(value: string) {
  return Array.from(value).length;
}

export const emailInput = Joi.string()
  .trim()
  .lowercase()
  .email()
  .max(254)
  .required();

export const newPasswordInput = Joi.string()
  .custom((value: string, helpers) => {
    const length = passwordCodePointLength(value);

    if (
      length < MIN_NEW_PASSWORD_CODE_POINTS ||
      length > MAX_PASSWORD_CODE_POINTS
    ) {
      return helpers.error("password.newLength");
    }
    if (/\p{Cc}/u.test(value)) {
      return helpers.error("password.controlCharacter");
    }
    if (!/\p{Lu}/u.test(value)) {
      return helpers.error("password.uppercase");
    }
    if (!/[\p{P}\p{S}]/u.test(value)) {
      return helpers.error("password.symbol");
    }

    return value;
  })
  .required()
  .messages({
    "password.newLength":
      "{{#label}} must contain between 9 and 128 Unicode characters",
    "password.controlCharacter":
      "{{#label}} must not contain control characters",
    "password.uppercase":
      "{{#label}} must contain at least one uppercase letter",
    "password.symbol":
      "{{#label}} must contain at least one punctuation mark or symbol",
  });

export const loginPasswordInput = Joi.string()
  .custom((value: string, helpers) => {
    const length = passwordCodePointLength(value);

    if (length < 1 || length > MAX_PASSWORD_CODE_POINTS) {
      return helpers.error("password.loginLength");
    }

    return value;
  })
  .required()
  .messages({
    "password.loginLength":
      "{{#label}} must contain between 1 and 128 Unicode characters",
  });
