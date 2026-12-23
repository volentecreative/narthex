# Pre-publish check

Before any publish (site or CMS items), go through these checks and fix anything you added that doesn't pass, then publish. There's no need to list each check in your reply; a normal summary of the work is enough. If something fails that you can't fix, or that the person made themselves, hold the publish and tell them in a sentence what's off and ask whether to go ahead.

1. **Classes.** Look at the styles you created or changed. Remove any that duplicate an existing class or utility, hold a margin a spacer or section setting already covers, use px, or carry an unclear name (`Div Block 3`, page-named copies); use the existing one instead. Mention any new class you kept, and why, in your summary.
2. **Code.** Compare site and page head/footer code, registered scripts (data_scripts_tool) and HtmlEmbeds on the pages you touched with what was there before. Remove anything new the person didn't hand you word for word. Never load a script, font or widget site-wide for one page.
3. **Weight.** Photos you added are WebP or AVIF, at most 2x display width, under about 300 KB; resize and re-upload anything heavier. No video files uploaded to Webflow. No new font families or weights.
4. **Structure.** One H1, headings in order, nothing under the hero repeating it, every section a section component, hidden sections toggled off rather than deleted, new pages still drafts unless asked otherwise.
5. **Links.** Links you added or changed open a real page: no 404s, staging URLs or bare `#`.
