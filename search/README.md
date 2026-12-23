# Site search

A search box for a Webflow site, with no search service and no Worker. A GitHub
Action reads the site's public pages every few hours and commits a small JSON
index to a `search-index` branch of the site's own repo. jsDelivr serves it, and
the `search` module searches it in the browser.

## Add it to a site

1. **Config.** Put `search.config.json` in the site's repo (below).
2. **Action.** Add `.github/workflows/search-index.yml` on the default branch:

   ```yaml
   name: Search index
   on:
     schedule: [{ cron: '23 */6 * * *' }]
     workflow_dispatch:
   permissions: { contents: write }
   concurrency: { group: search-index }
   jobs:
     build:
       runs-on: ubuntu-latest
       timeout-minutes: 30
       steps:
         - uses: actions/checkout@v4
         - uses: volentecreative/narthex/search@v0.13.2
   ```

   Or once by hand, from the site's repo: `<narthex>/search/publish.sh search.config.json`.
3. **Markup.** The roles are listed at the top of [`src/modules/search.js`](../src/modules/search.js).
   On the modal: `vci-search="modal"` and `vci-search-index="owner/repo@search-index"`.
4. **Script.** `dist/search.min.js`, deferred, site-wide.

## Tag the content

Attributes in Webflow, so a class can be renamed without breaking search:

| Attribute | Where |
| --- | --- |
| `vci-search-item="<type id>"` | A card that is a result of its own: a sermon in the list, a person on a team page. The value can be bound to a CMS field. |
| `vci-search-field="<name>"` | Inside it: `title`, `speaker`, `series`, `role`, `passage`, `date`, `image` (the image or a wrapper), or `text` (a long text to search). |
| `vci-search-skip` | Anything to leave out of a page's text, such as a repeated call to action. |

A tagged list then needs only `path`, `prefix`, and `type` in the config, and tagged
people need nothing. Selectors in the config are for sites that cannot be tagged.

## Config

| Field | What it is |
| --- | --- |
| `site` | Address to read. |
| `types` | `[{ id, label }]`, every kind of result. The ids are the filter buttons' values. |
| `latest` | `{ type, label }` shown before anything is typed. |
| `lists` | CMS lists whose cards hold everything worth searching, so item pages are never fetched: `path`, `prefix` of the item links, `type`, and optionally `item` (selector), `fields`, `types` (the item's value or `kind` field → type), `text` (selector), `fresh` (re-read when search opens, so new items show at once). |
| `inside` | Untagged records on other pages, such as people: `type`, `item`, `fields`. Same title twice on a page is one record with both roles. |
| `faq` | `{ item, question, answer }` selectors. Default: the accordion module's roles. Questions are searchable as part of their page. |
| `skip` | Untagged selectors to leave out of a page's text, such as a repeated call to action. |
| `private` | Paths to leave out. `noindex` pages always are. |
| `floor` | `{ type: least }`. Fewer than this stops the publish. |

Fields: `title`, `speaker`, `series`, `role`, `passage`, `date`, `image`, `kind`. A
value is a selector, `selector@attribute`, or `selector[]` for every match.

Other pages come from `/sitemap.xml`, or by following links when there is none
(a staging site). Pages are named from `<title>`, up to ` | `.

## Safety

Nothing is published if a page cannot be read, a type falls by more than a tenth,
or a title does not find itself. After removing content on purpose, run
`publish.sh search.config.json --force` once.

## Analytics

Sent through the page's `gtag`, if it has one. Register the parameters as custom
dimensions (`results_count` as a metric) to see them in reports.

| Event | Parameters |
| --- | --- |
| `search_open` | `method`: button, shortcut |
| `search` | `search_term`, `results_count`, `search_filter` |
| `search_no_results` | `search_term`, `search_filter` |
| `search_select` | `search_term`, `search_filter`, `result_type`, `result_title`, `result_path`, `result_position` |
| `search_error` | `stage` |

Terms that look like an email address or phone number are sent as `(redacted)`.
