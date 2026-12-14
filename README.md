# Section Categories

An Obsidian plugin for colour-coding sections of your notes by category.

Folder colour plugins colour notes by where they live. Section Categories colours them by what they are about, at the level of individual sections. Tag the section under a heading as "Criminal" or "To revise" and it gets that category's colour, wherever the note lives. Then see every section in a category across your whole vault in one panel.

## Status

Early development. Not yet in the community plugin list.

## Planned features

- [x] Define named categories with colours in settings
- [x] Tag the section under the cursor with a category using a hotkey or the right-click menu
- [x] A command for each category, so each one can have its own hotkey
- [x] Category suggestions while typing a marker by hand
- [x] Settings for the order of categories, the strength of their colours, and the explorer dots
- [x] Coloured bands on tagged sections in the editor
- [x] Category markers hidden in live preview until you need them
- [x] Labels beside each heading showing all of its categories
- [x] Coloured bands in reading view
- [x] A side panel listing every section in a category across the vault
- [x] Export the sections listed in the panel to one note, with links to the originals
- [x] Change a section's categories by right-clicking it in the panel
- [x] Text previews in the panel, which can be turned off in settings
- [x] Search in the panel, and filters for sections with several categories
- [x] A list of tags that match no category, to catch typos and leftovers
- [x] Commands to jump to the next or previous section in a category
- [x] Category dots next to notes in the file explorer

## Development

Requires Node.js and npm.

```
npm install
npm run dev
```

`npm run dev` rebuilds on every save and copies the plugin into a test vault at `../test-vault`, if that folder exists. Enable the plugin in that vault under Settings, Community plugins.

`npm run build` type-checks the code and makes a minified production build.

`npm test` runs the tests once, and `npm run test:watch` reruns them on every save. They use a stand-in for Obsidian, so changes still need trying in the test vault.

## Licence

MIT
