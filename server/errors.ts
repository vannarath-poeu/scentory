export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export const missing = () => new ApiError(404, "This item or catalog is unavailable.");
export const conflict = () => new ApiError(409, "This scent has changed or already exists. Refresh your inventory and try again.");
export const unauthorized = () => new ApiError(401, "Sign in to continue.");
