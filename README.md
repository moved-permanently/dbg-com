# dbg-com

Deutsche Börse Group showcase on AEM Edge Delivery Services, with Document Authoring (DA) as content source.

- Code: this repository, shared by every brand site (repoless).
- Sites: `moved-permanently/dbg-com` (Deutsche Börse Group), `moved-permanently/dbg-eurex` (Eurex).
- Preview: https://main--dbg-com--moved-permanently.aem.page/, https://main--dbg-eurex--moved-permanently.aem.page/
- Content: https://da.live/#/moved-permanently/dbg-com

The first commit is the code of the aem.new migration `aemcoder/baa7a5a1` (Experience Modernization Agent),
read from its code bus on 2026-11-30.

## Development

```sh
npm ci
npm run lint
npx -y @adobe/aem-cli up
```
