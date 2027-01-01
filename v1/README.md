# Gettin' Mappy (Tableau viz extension)

Tile maps, hex maps and real-shape maps for Tableau worksheets, with one-click style swapping. The same extension also draws your own grid, a periodic table and a parliament chart. It is plain HTML and JavaScript with no build step. Data never leaves the viewer's browser.

![US states as a tile map colored by Profit Ratio, with each state's code and value](screenshot.png)

## Highlights

- **Maps:** US states and DC, US and Canada together, Canada, and the world by country. Automatic picks the one that fits your data
- **Styles:** squares, hexes, circles, sized squares and real shapes. Swap with one click, or with a parameter
- **More than maps:** paste your own grid from a spreadsheet, use the periodic table, or turn shares into parliament seats
- **Every place always shows**, even when a filter removes its data, once you've picked a map in Format or Automatic has found one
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
| Label | Up to three fields | Shown on each place, in place of the Color value. Sized squares and labels listed at the side have room for the first one only |
| Tooltip | Anything | Shown in Tableau's own tooltip, for places with one row |

**One row per place works best.** With more rows, sums and counts are added up. Ratios and averages can't be, so they are left out rather than shown wrong, and a note tells you while you edit. Places with more than one row show no tooltip, because Tableau's tooltip describes one mark.

## Showing change

Drop a measure such as sales growth on Label or Tooltip, then pick it in Format as the change field. Each place gets ▲ or ▼ with the amount. In a parliament chart it shows beside the seat numbers, so it needs Show the number turned on and room for the party names.

## Your own grid

Lay it out in a spreadsheet with one name per cell, and copy it. In Format → Map, set **Which map** to **Your own grid** and paste it in the box that appears. Empty cells leave gaps. With Sub-Category on Location, this makes a grid with a hole in the middle:

```
Phones,Chairs,Storage
Binders,,Machines
Copiers,Bookcases,Paper
```

## Parliament chart

Put a dimension such as Sub-Category on Location and a measure such as Sales on Size, then pick Parliament in Format → Map. Small whole numbers are used as real seats. Anything else is scaled to 100 seats, or a count you choose.

## Letting viewers swap styles

Viewers can't change the style unless you allow it. Turn on the style buttons in Format → Viewers, or pick a string parameter there with values such as Squares, Hexes, Circles, Sized squares and Real shapes.

## Countries and borders

Governments don't all agree on borders or on which places are countries, so here is what the world map follows. Last checked: December 31, 2026.

**Borders** follow the United Nations. Crimea is drawn with Ukraine and the Golan Heights with Syria. Western Sahara is blank. Kashmir is drawn along today's lines of control, which the UN treats as unsettled, and the Siachen Glacier at its northern end is blank because no line was agreed there.

**Which places get a tile, and their names,** is the author's choice in Format → Map → Country list:

| Country list | Taiwan | Kosovo | Vatican City | Names, for example |
|---|---|---|---|---|
| All places (default) | Own place | Own place | Own place | Palestine, South Korea |
| United Nations | Drawn with China | Drawn with Serbia | Own place | State of Palestine, Republic of Korea |
| ISO country codes | Own place | Drawn with Serbia | Own place | Palestine, State of; Korea, Republic of |
| World Bank | Left out | Own place | Left out | West Bank and Gaza; Korea, Rep. |

A place of its own means data can go there. It isn't a statement about its status. When a list leaves out a place that is in your data, its numbers are never added to another country for you. The name shows up under "Names that didn't match" while you edit, and you decide.

The spellings each list uses work whichever list you pick, and old names do too, so Turkey still finds Türkiye. The lists are checked before each release, and changes are noted in [CHANGELOG.md](CHANGELOG.md).

## Good to know

- Tableau Cloud leaves extensions that load from the web out of image exports, and may leave them blank in PDF and PowerPoint files.
- Borders are simplified for dashboards and are not for legal or survey use. See [Countries and borders](#countries-and-borders).
- On the world map, some very small countries are too small to see as real shapes. The other styles show them all at the same size.
- Most territories aren't on the world map even when a country list includes them, so they show up as names that didn't match. French Guiana and Réunion are drawn as part of France.
- Dominica matches by name or by its two-letter code, not its three-letter one.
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
