=== Neatve Access Audit ===
Contributors: oozan
Tags: accessibility, wcag, seo, alt text, open graph
Requires at least: 6.5
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 2.2.5
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Accessibility (WCAG 2.2) and search checker: live inspector, vision simulator, theme scan, alt text fixer, SEO previews. No overlay.

== Description ==

Neatve Access Audit checks your posts, pages and theme against more than 35 common WCAG 2.2 problems and helps you fix them where you already work: in the editor, in the media library and on the live page.

It does **not** add an "overlay" widget to your site. It finds real problems so you can fix them at the source. Nothing is added to the pages visitors see unless you switch on one of the small, optional front-end fixes or the Search & social output.

= New in 2.2: search & social =

Accessible pages and well-ranked pages need many of the same things: real titles, descriptions, headings and alt text. 2.2 adds the search side.

* **Search & social check**: reads your home page, a post, a page and an archive the way Google and social networks do. You get a score, a Google result preview, a social card preview and a checklist covering titles, descriptions, canonical links, robots rules, Open Graph, X cards, structured data, headings, alt text, image sizes, internal links, language, viewport and site icon. It also flags titles and descriptions repeated across pages.
* **SEO tab in the live inspector**: the same checks and previews for whatever page you are looking at.
* **Titles & descriptions editor**: every post and page in one list, filtered to the ones that need work. Open a row, write, watch the preview update and save.
* **Search & social panel in the block editor**: search title and meta description with length meters, Google and social previews, and a "Hide from search results" switch.
* **Search & social output (one switch, off by default)**: meta descriptions (yours, or generated from the excerpt), Open Graph and X card tags with the featured image or a default share image, JSON-LD structured data (WebSite with search box, organisation or person, WebPage, BlogPosting, BreadcrumbList), custom home title and description, title separator, noindex for attachment, date, author or tag archives, posts hidden from search kept out of the sitemap, and Google, Bing, Yandex and Pinterest verification tags.
* **Plays well with SEO plugins**: when Yoast SEO, Rank Math, All in One SEO, SEOPress, The SEO Framework, Slim SEO or Squirrly SEO is active, the output stands down by itself so nothing is printed twice. The checks keep working as a second opinion.
* **Get set up**: a short checklist on the overview walks new users through the first five minutes.

= New in 2.1: check the page as visitors see it =

* **Live page inspector**: click "Check this page" in the toolbar on any page of your site (or press Alt+Shift+A). A panel lists every problem, with markers on the page. Click one to jump to it. It checks the real rendered page, theme header, menus and footer included, with real colours.
* **Vision simulator**: see the page with protanopia, deuteranopia, tritanopia, achromatopsia, blurred vision or low contrast.
* **Stress tests**: WCAG 1.4.12 text spacing, text at 200% and every image labelled with its alt text.
* **Keyboard map**: numbers every focus stop and draws the tab path. Step through it with Next and Previous.
* **Outline**: the heading tree and landmarks of the page, with skipped levels highlighted.
* **WCAG 2.2 checks only a live page can do**: real text contrast, target size (2.5.8) and removed focus outlines (2.4.7).
* **Theme & template scan**: checks your home page, a post, a page, an archive, search results and the 404 page in one click, and highlights problems found on most templates, which come from the theme.
* **Front-end fixes (opt-in)**: skip link, visible focus ring, new tab warnings, allow zoom, reduce motion and underlined content links.
* **Rule library**: every check explained, with why it matters, how to fix it and a failing and passing code example. Change severity or switch a rule off right there.
* **Command palette**: press Search in the report (or ⌘K / Ctrl+K on WordPress 6.8 and older) to jump to a section, run an action or find a page by title.

= What it checks =

* **Images**: missing alt text, file names or placeholders as alt text, overlong alt text, alt text that repeats the caption
* **Links**: empty links, vague text ("click here", "read more", "devamını oku"…), raw URLs as link text, new tabs without warning, document links without the file type, duplicate adjacent links
* **Structure**: empty headings, skipped heading levels, H1 inside content, long texts without headings, fake lists typed with dashes, tables without header cells, justified text
* **Colour**: text contrast below 4.5:1 (3:1 for large text), including theme palette colours, with a suggested passing colour. Optional AAA (7:1) check.
* **Forms & controls**: buttons without a name, form fields without a label
* **Media & embeds**: iframes without a title, autoplaying audio, videos without captions
* **ARIA & keyboard**: focusable elements hidden with aria-hidden, positive tabindex, duplicate ids

= Where it helps =

* **Dashboard**: an animated site score, trend chart, score distribution, the most common problems, issues by category and WCAG principle (POUR), and a breakdown by content type.
* **Problems by page**: filter by problem, severity, content type and status, sort by score, title or date, expand any page to see its issues grouped by rule, and re-check it in one click.
* **Ignore false positives**: mark a single issue as ignored. It stays visible (if you want), but no longer counts towards the score.
* **Image alt text fixer**: a visual grid of your media library with inline editing, file-name suggestions, a decorative option and bulk save. The text is also filled into posts that show the image without alt text. Existing alt text is never overwritten.
* **Contrast checker**: pick any two colours or your theme palette, see AA/AAA results instantly and get the closest passing colour. A palette matrix shows every text/background pair of your theme.
* **Editor sidebar**: checks the post while you type, including unsaved changes, and jumps to the block with the problem.
* **Pre-publish check**: show problems before publishing, or block publishing until errors are fixed or ignored.
* **Scheduled scans & email reports**: daily or weekly background scans with an HTML email summary.
* **Exports**: CSV (one row per issue), JSON, or a print-friendly page for PDF.
* **Accessibility statement**: answer a few questions, see a live preview and get a draft statement page (useful for the European Accessibility Act and similar laws).
* **Everywhere else**: a sortable score column in post lists, a dashboard widget and the page score in the admin toolbar.

= Fine-grained control =

* Choose the conformance target (A, AA or AAA)
* Turn any check on or off and change its severity
* Change how many points each severity costs
* Add your own vague link phrases in any language
* Skip parts of the page (for example `.ad-slot` or `#cookie-box`)
* Import and export settings between sites

Scans run in small batches, so they are safe on shared hosting and large sites.

= Honest limits =

Automated checks catch many common problems, but not all of them. How things sound in a screen reader, and whether text and alt descriptions make sense, still need a human. The keyboard map and the simulators make that manual testing faster.

= Privacy =

The plugin does not send any data to external services. The search check reads your own pages in your browser; it does not contact Google or any other search engine. Scan results are stored in your own database. The inspector and the template scan run in your browser and only load pages of your own site. Email reports are only sent when you turn them on, to the addresses you choose.

== Installation ==

1. In your admin go to Plugins → Add New, search for "Neatve Access Audit", install and activate it.
2. Open **Access Audit** in the admin menu and click **Scan my site**.
3. Work through the problems, starting with errors.
4. Optional: in **Settings → Automation**, turn on weekly scans and email reports.

== Frequently Asked Questions ==

= Will this make my site legally compliant? =

No tool can promise that. This plugin helps you find and fix a large share of content problems and publish an accessibility statement. Combine it with manual testing.

= Does it slow down my site? =

No. The inspector only loads for logged-in editors who see the toolbar. Visitors get nothing, unless you switch on a front-end fix; those add a few hundred bytes of CSS and a tiny script.

= Is the front-end fixes feature an overlay? =

No. There is no widget, no toolbar for visitors and nothing that changes your content. Each fix repairs one specific, well-known theme problem, it is off until you turn it on, and the inspector shows whether the theme still needs it. The real fix is still to correct the theme.

= Why does the inspector find problems the site report does not? =

The site report checks the content you write. The inspector checks the whole rendered page, including what the theme and other plugins add, and can measure real colours and sizes.

= Which editors are supported? =

The block editor gets the sidebar, status line and pre-publish panel. Content made with the classic editor, page builders that save HTML, and shortcodes is still checked in the site report.

= What does "ignore" do? =

It marks one specific issue on one page as reviewed (for example a false positive). The issue no longer counts towards the score. If the content changes and the issue disappears, the ignore is forgotten automatically.

= Who can see the report? =

Editors and administrators. Only administrators can change settings. Developers can change this with the `nvaa_view_capability` filter.

= Scheduled scans do not run. =

Scheduled scans use WP-Cron, which runs when someone visits your site. On very quiet sites, set up a real cron job that calls `wp-cron.php`.

== Screenshots ==

1. Overview with site score, trend and most common problems.
2. Live page inspector with markers on the page.
3. Vision simulator and keyboard tab order map.
4. Theme & template scan with problems shared by most templates.
5. Problems by page with filters and grouped issues.
6. Image alt text fixer with suggestions and bulk save.
7. Rule library with code examples.
8. Command palette.
9. Contrast checker and theme palette matrix.
10. Editor sidebar while writing.
11. Search & social check with Google and social card previews.
12. Titles & descriptions editor with live preview.
13. Search & social panel in the block editor.

== Developer notes ==

Filters:

* `nvaa_rules` – change rule severities, titles or help texts.
* `nvaa_scanner_options` – change the palette, default colours, disabled rules or exclusions used by the scanner.
* `nvaa_scan_html` – change the HTML that is checked for a post.
* `nvaa_view_capability` – who can see the report (default `edit_others_posts`).
* `nvaa_report_email` – change the report email before it is sent.
* `nvaa_inspector_capability` – who can use the on-page inspector (default `edit_posts`).
* `nvaa_active_fixes` – change which front-end fixes run on a request.
* `nvaa_template_urls` – change the pages the template scan and the search check visit.
* `nvaa_seo_output` – force Search & social output on or off (for example to run it next to another SEO plugin).
* `nvaa_seo_list_limit` – how many posts the titles and descriptions filters check (default 5000).
* `nvaa_seo_schema` – change the JSON-LD graph before it is printed.

Post meta (registered for the checked post types and available in the REST API): `_nvaa_seo_title`, `_nvaa_seo_description`, `_nvaa_seo_noindex`.

JavaScript: on the front end, `window.nvaaInspector.open()` opens the inspector, `window.nvaaEngine.run( document, { live: true } )` returns the raw accessibility results and `window.nvaaSeo.run( document )` the search checklist.

Actions:

* `nvaa_post_scanned` – after a post was scanned (`$post_id`, `$issues`).
* `nvaa_settings_saved` – after settings were saved.

REST API: everything the admin uses is available under `/wp-json/nvaa/v1/` with the same permission checks.

== Changelog ==

= 2.2.5 =
* Fixed: on WordPress versions with their own command palette, ⌘K / Ctrl+K no longer opens two palettes at once. The shortcut opens the WordPress one; the report's search opens from its Search button.
* Fixed: the report's styles made the shortcut label in the WordPress toolbar hard to read.

= 2.2.4 =
* Security: scans started from the report only check, and only save results on, posts the current user can edit. The last scan date and the trend are updated by scans that cover all content.
* Security: saving alt text no longer reports how many other posts use an image, and the image list leaves out images that belong to posts the user cannot read.
* Security: report details of password-protected posts are only shown to users who can edit them.

= 2.2.3 =
* Security: report totals, score history, the post and search lists, image usage counts and the dashboard widget only count posts the current user can read.
* Security: the accessibility statement generator is limited to administrators, since its answers are site-wide settings.

= 2.2.2 =
* Security: the report, post list and export only include posts the current user is allowed to read.
* Security: the statement form no longer pre-fills the site admin email for users who cannot manage options.

= 2.2.1 =
* Fix: no description, image or word count is generated from password-protected posts.
* Fix: saving Search & social settings no longer changes the on/off switch.
* Fix: search results and the 404 page no longer lower the search score.
* Fix: the titles and descriptions filters check all content (up to 5000 items) and have pages.
* Fix: custom search titles are escaped.
* Fix: content scan reads posts directly, so translations are never skipped.
* Tweak: tabs wrap on narrow screens, the inspector no longer fades on every tab change, and the Guide button opens the rule library.

= 2.2.0 =
* New: Search & social tab with a site-wide search check, Google and social card previews, and a checklist of about 20 search checks per page.
* New: SEO view in the live inspector.
* New: titles & descriptions editor for all posts and pages, with filters and live previews.
* New: Search & social panel in the block editor (search title, meta description, hide from search).
* New: optional Search & social output: meta description, Open Graph, X cards, JSON-LD, robots rules, sitemap tidy-up, home title and description, title separator, verification tags. Stands down automatically when a dedicated SEO plugin is active.
* New: "Get set up" checklist on the overview.

= 2.1.0 =
* New: live page inspector on the front end (toolbar button or Alt+Shift+A) with issue markers, highlighting and a copyable report.
* New: vision simulator (six types), text spacing, 200% text and alt text overlays.
* New: keyboard tab order map with step-through, heading outline and landmarks view.
* New page-level checks: page language, page title, zoom blocked, skip link, main landmark, unnamed navigation areas, missing or multiple h1, target size (WCAG 2.2), removed focus outlines.
* New: theme & template scan with problems shared across templates.
* New: six opt-in front-end fixes.
* New: rule library with explanations, code examples and inline rule settings.
* New: command palette (⌘K / Ctrl+K) with content search.
* New: "Inspect live page" link for every page in Problems by page.

= 2.0.0 =
* New dashboard: trend chart, score distribution, categories, WCAG principles, content types, pages that need attention.
* New: 10 more checks (alt repeats caption, raw URL links, document links, duplicate adjacent links, long content without headings, fake lists, justified text, AAA contrast, aria-hidden focusable, positive tabindex, duplicate ids).
* New: ignore individual issues (false positives).
* New: contrast checker with suggestions and theme palette matrix; contrast issues now suggest a passing colour.
* New: bulk alt text editing with suggestions from file names.
* New: scheduled scans (daily/weekly) and HTML email reports.
* New: CSV, JSON and print exports.
* New: per-check severity, score weights, conformance target, custom vague link phrases, excluded elements, statuses to check.
* New: settings import/export and reset.
* New: dashboard widget, admin toolbar score, sortable list column.
* New: pre-publish gate (warn or block) and an editor status line.
* New: statement generator with live preview, WCAG version, assessment method, measures and compatibility.
* Improved: readable JavaScript source with no build step.

= 1.0.0 =
* First release.

== Upgrade Notice ==

= 2.2.5 =
Fixes two command palettes opening at once and a hard-to-read toolbar label on recent WordPress versions.

= 2.2.4 =
Security fix: scans only update posts the current user can edit, and image tools no longer reveal other users' private posts.

= 2.2.3 =
Security fix: report figures respect each user's access to private and draft posts. The statement generator now needs an administrator.

= 2.2.2 =
Security fix: report exports and lists respect each user's access to private and draft posts.

= 2.2.1 =
Privacy fix: text of password-protected posts is no longer used for public meta tags. Update if you use Search & social output.

= 2.2.0 =
New Search & social tools: see how every page looks in Google and when shared, edit titles and descriptions with live previews, and optionally add meta tags and structured data.

= 2.1.0 =
Check any live page with the new inspector and vision simulator, scan your theme templates and switch on optional front-end fixes.

= 2.0.0 =
Big update: dashboard with trends, issue explorer, ignore false positives, contrast checker, scheduled scans and email reports. Run a new scan after updating.
