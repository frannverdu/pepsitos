/** Error de negocio con su status HTTP, para que errorHandler lo mapee solo. */
class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

module.exports = AppError;
