export function readAccountCsrfToken() {
  const prefix = 'emag_csrf=';
  return document.cookie.split('; ').find((item) => item.startsWith(prefix))?.slice(prefix.length) ?? '';
}
