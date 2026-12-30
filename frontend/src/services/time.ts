let zone: string | undefined;

/** Times are stored in UTC and shown in the person's chosen zone, else the project's (BR-03). Without either, the browser's applies. */
export function setZone(timezone?: string) {
  zone = timezone || undefined;
}
export const when = (value: string | Date) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone }).format(new Date(value));
export const zones = () => Intl.supportedValuesOf('timeZone');
