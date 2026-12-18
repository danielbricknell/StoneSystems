// Whether the app can use the project's private Vercel Blob store.
//
// A store connected to the project the newer way gives it BLOB_STORE_ID and
// signs in with Vercel's own short-lived credentials (OIDC); an older
// connection gives BLOB_READ_WRITE_TOKEN instead. @vercel/blob handles
// either. With neither (a local preview) files are kept on disk.
export const blobStoreConfigured = () =>
  !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
