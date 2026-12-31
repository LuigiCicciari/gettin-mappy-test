# Privacy

Gettin' Mappy runs entirely in the viewer's web browser, inside Tableau.

## Your data

- The extension reads the summary data of the worksheet it's on, through Tableau's Extensions API, and draws the map from it in the browser.
- That data is never sent anywhere. The only files the extension loads are its own, including the map shapes, from the same place as the extension itself.
- There are no analytics, no tracking and no cookies.

## What is stored, and where

The settings an author chooses in Format are saved in the Tableau workbook, like any other extension settings. They can include a pasted grid and the names an author matched by hand. Nothing is saved on the viewer's computer.

## Hosting

The hosted copy is served by GitHub Pages at `luigicicciari.github.io/gettin-mappy/`. Like any web host, GitHub receives the viewer's IP address and browser details when the extension's files are loaded, and handles them under the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). Map shapes load only when a map needs them, so those requests show which built-in map was drawn. No worksheet data is part of any request.

Organizations that prefer not to load anything from GitHub can host their own copy (see "Hosting your own copy" in the [README](README.md)).

## Contact

Questions: tableau@cicciari.com
