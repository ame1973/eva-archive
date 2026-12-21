# Security policy

## Reporting a vulnerability

If you find a security issue in EVA Archive (for example, a way to
inject content into pages, break out of the bookmark import, or abuse
the deployment pipeline), please report it privately first:

- Email **info@huanxiang.io** with the affected page or file, the
  steps to reproduce, and the impact you observed.
- Or open an issue in the
  [issue tracker](https://github.com/ame1973/eva-archive/issues) if
  the problem is not sensitive.

Do not include credentials, cookies, personal data or exploit payloads
aimed at third parties in a public issue. A minimal proof of concept
against your own local build is enough.

## Scope

The site is a static build with no accounts, no server-side database
and no user uploads. Reading preferences and bookmarks stay in the
browser. Reports about the hosting platforms themselves (GitHub
Pages, Cloudflare) belong with those providers.

## Response

This is a volunteer-maintained archive. Reports are reviewed as time
allows; confirmed issues in the site code are fixed in the open with
a normal commit.
