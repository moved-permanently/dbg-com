# AGENTS.md

Edge Delivery Services. Read a block first. Omissions are in the repo or known.

## Avoid
- `scripts/aem.js` is vendored. Never edit.
- Markup comes from the backend. `curl localhost:3000/x.plain.html` first.
- `buildAutoBlocks` rewrites content before your block runs.
- Authors omit and add cells. Decorate defensively.
- No build step; devDependencies only.
- Scope CSS to `.blockname`; `-wrapper`/`-container` are section classes.
- `fragment/fragment.js` is the only cross-block import. Otherwise use `/scripts/`.

## Outdated
- `fstab.yaml`, `paths.json` are retired. Config lives at tools.aem.live.
- `helix-query.yaml` is only the source. Both sites read their copy in the site config: after a change, PUT it to `admin.hlx.page/config/moved-permanently/sites/{dbg-com,dbg-eurex}/content/query.yaml`.

## Remember
- `npx -y @adobe/aem-cli up`: local code, previewed content.
- Merging `main` ships code; content publishes separately.
- A PR without a `{branch}--{repo}--{owner}.aem.page/{path}` link is rejected.
- PR descriptions follow `.github/pull_request_template.md`: Before (`main--`) and After (`{branch}--`) links for each page the change touches, on `dbg-com` and on `dbg-eurex` (both sites run this code).
- All committed files are served. Use `.hlxignore`.
- Skills: `/plugin marketplace add adobe/skills`, then `aem-edge-delivery-services` (23 skills). For docs, search `site:www.aem.live <terms>`.
