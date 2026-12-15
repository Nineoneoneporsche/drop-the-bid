// PortOne V2 TEST channel for the KG이니시스 review (provider "portone_test").
// Both values are public client identifiers (they ride in every payment
// request); the channel uses Inicis's shared test MID, so no payment made
// through it moves money. The API secret is never needed client-side and
// does not belong here.
export const PORTONE_TEST_STORE_ID = "store-27461212-fe3f-4e88-a85b-648a4b2b0f08";
export const PORTONE_TEST_CHANNEL_KEY = "channel-key-c1c1d60a-f63b-42df-8033-9e69f46d8303";

// Hours the issued test 가상계좌 stays open for a deposit.
export const PORTONE_TEST_VA_VALID_HOURS = 1;

// PortOne returns a response with `code` set on failure. Closing the window
// is not an error worth showing.
export function isPortoneCancel(code: string | undefined, message: string | undefined): boolean {
  return code === "FAILURE_TYPE_PG" && !!message && /취소|cancel/i.test(message)
    || code === "PAY_PROCESS_CANCELED" || code === "USER_CANCEL";
}
