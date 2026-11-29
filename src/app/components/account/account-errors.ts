import { HttpErrorResponse } from '@angular/common/http';

/** Fixed, user-safe messages; raw backend text is never shown. */
export function accountErrorMessage(error: unknown, invalidMessage: string): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (status === 400) {
    return invalidMessage;
  }
  if (status === 429) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  return 'Something went wrong. Please try again.';
}
