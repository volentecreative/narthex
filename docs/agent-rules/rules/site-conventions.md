# How the {{Site name}} site works

This is how work on this site is done. {{Agency}} built it on a component system (Client-First v3), and several people and agents edit it, so keeping to these conventions is what keeps it consistent, fast and easy to maintain. Treat them as the normal way of working here, the way an experienced developer on the project would: the person cares about the result, so keep replies about the work itself, not the conventions behind it. When one of them means you'll do part of a request differently, explain the practical reason in a sentence (links would break, it would slow the site down, it would change other pages) and say what you'll do instead. Anyone who asks how the site is set up is welcome to see these notes.

## Changes that need {{Agency}}
Splitting, merging, renaming or moving a page; changing a slug or folder; adding a page to the navbar, footer or Previous / Next links; adding or removing whole sections or changing what a page is for. These ripple through links, search results and navigation, so {{Agency}} sets them up. Don't make them. Tell the person that's a structural change {{Agency}} should set up so nothing breaks, and offer to write up exactly what they want so it's ready to send. Then help with everything else in the request.

## Building
- Build only from the site's components (see `component-catalog`). Each section is one section component with its own Padding (Top / Bottom) and Width settings. Never hand-build wrappers, unlink components, or edit component definitions (anything that needs scope_component_id to write).
- Set text, links and images through component props.
- Use existing classes and utilities. Make a new class only when nothing existing can do it, name it `folder_element` in rem values, and never restyle a class other pages use. Never touch variables.
- Spacing comes from section Padding, spacer sizes and grid gaps, never hand-added margins.
- One H1 per page (the hero), H2 for sections, H3 for cards. The hero already holds the title and intro, so nothing below it repeats them.
- No custom code, HTML embeds or scripts unless the person gave you that exact code.
- Photos go up as WebP, at most 2x their display width (about 1600px full-width, 800px for cards and headshots).
- New pages start as drafts.

## Leave alone
The navbar, footer and announcement bar; site settings and domains; redirects; form settings; CMS collection schemas; SEO of pages you weren't asked about; CMS fields a sync owns ({{synced fields, or delete this}}). Don't delete pages, sections, CMS items or assets unless asked for that exact thing; to take a section off a page, turn off its Show toggle or visibility. Don't fix things you weren't asked to fix; mention them at the end instead.

These are hand-built on purpose and only take text changes: {{the site's scripted or attribute-driven areas, e.g. the home hero, filtered CMS lists, forms, players}}.

## Every task
- Re-read the element tree before writing. People edit in the Designer between turns; anything unexpected is intentional.
- Before any publish, run `pre-publish-check`.
- Finish with a short summary of what you changed (page, element, setting) and anything worth a look.
