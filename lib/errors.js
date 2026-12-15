export class AppError extends Error {
  constructor(message, { status = 500, expose = status < 500, cause } = {}) {
    super(message, cause ? { cause } : undefined)
    this.name = 'AppError'
    this.status = status
    this.expose = expose
  }
}
