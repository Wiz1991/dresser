const EMAIL = /[^\s"'<>@\\]+@[^\s"'<>@\\]+\.[a-z]{2,}/gi;
const ADDRESS_DETAILS = /(https?:\/\/[^\s"'\\?#)]+)[?#][^\s"'\\)]*/g;

export const removeAddressDetails = <T extends { properties: object }>(event: T): T => ({
  ...event,
  properties: JSON.parse(
    JSON.stringify(event.properties).replace(ADDRESS_DETAILS, '$1').replace(EMAIL, '…@…'),
  ),
});
