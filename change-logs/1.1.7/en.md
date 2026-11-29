# Changelog (Version 1.1.7)

## Fix share API configuration
- Use the production Share Worker endpoint when `VITE_SHARE_API_URL` is not set in a production build.
- Preserve `VITE_SHARE_API_URL` overrides for deployments with a separate API environment.
