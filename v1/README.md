# Gettin' Mappy (Tableau viz extension)

Tile maps, hex maps and real-shape maps for Tableau worksheets, with one-click style swapping. The same extension also draws your own grid, a periodic table and a parliament chart. It is plain HTML and JavaScript with no build step. Data never leaves the viewer's browser.

![US states as a tile map colored by Profit Ratio, with each state's code and value](screenshot.png)

## Highlights

- **Maps:** US states and DC, US and Canada together, Canada, and the world by country. Automatic picks the one that fits your data
- **Styles:** squares, hexes, circles, sized squares and real shapes. Swap with one click, or with a parameter
- **More than maps:** paste your own grid from a spreadsheet, use the periodic table, or turn shares into parliament seats
- **Every place always shows**, even when a filter removes its data
- **Forgiving names:** "CA", "Calif." and "California" all find California. Names that don't match are listed for you while editing, and you can match them by hand
- Labels with codes, names and up to three values, ▲ and ▼ for change, and side labels for small states
- Colorblind-safe colors in round-number steps, with loss and gain always split at zero
- Keyboard navigation and screen-reader support
- No data leaves the dashboard, and there are no analytics or cookies

## Get started

**Requirements:** Tableau 2024.2 or later (Desktop, Server or Cloud), which added viz extensions.

1. Download [GettinMappy.trex](https://github.com/LuigiCicciari/gettin-mappy/raw/main/GettinMappy.trex). It's a small file that points to the hosted copy, so there is nothing to install.
2. In a worksheet, open the Marks card type menu, choose **Add Extension** → **Access Local Viz Extensions**, and pick the `.trex`.
3. With Sample - Superstore: drag **State/Province** to **Location** and **Profit Ratio** to **Color**. That's a map.
4. Choose **Format Extension** on the Marks card to change the style and everything else.

On Tableau Cloud or Tableau Server, a site admin must first add `https://luigicicciari.github.io/gettin-mappy/index.html` to the allowed extensions.

## The Marks card

| Tile | What to drop | What it does |
|---|---|---|
| Location | One dimension, such as State/Province | The places. For a grid or parliament chart, any dimension |
| Color | A measure such as Profit Ratio, or a dimension such as Region | Colors the places. Dimensions also get a symbol |
| Size | One measure, such as Sales | Sizes the squares in Sized squares, or sets the seats in a parliament chart |
| Label | Up to three fields | Shown on each place, in place of the Color value |
| Tooltip | Anything | Shown in Tableau's own tooltip |

**One row per place works best.** With more rows, sums and counts are added up. Ratios and averages can't be, so they are left out rather than shown wrong, and a note tells you while you edit.

## Showing change

Drop a measure such as sales growth on Label or Tooltip, then pick it in Format as the change field. Each place gets ▲ or ▼ with the amount.

## Your own grid

Lay it out in a spreadsheet with one name per cell, copy it, and paste it in Format → Map. Empty cells leave gaps. With Sub-Category on Location, this makes a grid with a hole in the middle:

```
Phones,Chairs,Storage
Binders,,Machines
Copiers,Bookcases,Paper
```

## Parliament chart

Put a dimension such as Sub-Category on Location and a measure such as Sales on Size, then pick Parliament in Format → Map. Small whole numbers are used as real seats. Anything else is scaled to 100 seats, or a count you choose.

## Letting viewers swap styles

Viewers can't change the style unless you allow it. Turn on the style buttons in Format → Viewers, or pick a string parameter there with values such as Squares, Hexes, Circles, Sized squares and Real shapes.

## Good to know

- Tableau Cloud leaves extensions that load from the web out of image exports, and may leave them blank in PDF and PowerPoint files.
- Borders are simplified for dashboards. They are not for legal or survey use, and they don't take a position on any dispute.
- On the world map, some very small countries are too small to see as real shapes. The other styles show them all at the same size.
- US maps cover the 50 states and DC. Puerto Rico is on the world map. Some smaller territories, such as Guam, Bermuda and Macao, aren't on any map yet.
- "Georgia" is the state on the US maps and the country on the world map.

## Hosting your own copy

Copy `index.html`, `format.html`, `icon.png` and the `src`, `css`, `data` and `lib` folders to any HTTPS web server your Tableau users can reach. Change the `<url>` in a copy of `GettinMappy.trex` to your address, and add that address to the allowed extensions.

## Privacy

Data never leaves the browser, and there are no analytics or cookies. See [PRIVACY.md](PRIVACY.md).

## Support

Found a problem or have an idea? [Open an issue on GitHub](https://github.com/LuigiCicciari/gettin-mappy/issues) with your Tableau version, what you did and what you expected. Please leave out any confidential data. Support is best effort, from one maintainer. To report a security problem, email tableau@cicciari.com instead.

## License

[MIT](LICENSE). Map data and libraries are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Tableau is a trademark of Salesforce, Inc. This is an independent project, not made or endorsed by Tableau or Salesforce.
