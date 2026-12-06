function validateQueryEnums(allowedValues) {
  return (req, res, next) => {
    for (const [field, values] of Object.entries(allowedValues)) {
      const value = req.query[field];
      if (value !== undefined && !values.includes(value)) {
        return res.status(400).json({ message: `Invalid ${field} query parameter` });
      }
    }
    return next();
  };
}

module.exports = validateQueryEnums;
