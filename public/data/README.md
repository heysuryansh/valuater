# Data in this folder

The MIT licence of this repo covers the code. These files keep the terms of their sources.

## `lots/`: sold lots, by maker

- **Source:** [Art and Collectibles Auction Results, May to November 2026](https://huggingface.co/datasets/pandorlabs/art-auction-results), by **PandorLabs ([pandorlabs.com](https://www.pandorlabs.com))**.
- **Licence:** [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). Credit PandorLabs, no commercial use, no changed versions. The dataset was published under CC BY 4.0 on 11 November 2026 and moved to this licence on 14 December 2026. This repo follows the newer, stricter one.
- **What is here:** an excerpt, 24,429 of the 68,467 lots, those with a clearly named maker. Rows and columns are left out and long texts end in "…". Every other value is as published. The name lists (`n`, `k`) are an index to the rows, added for this app.
- **Rebuild:** `python3 scripts/build-lots.py auction_results_2026h1.parquet public/data/lots`
- **Remove it** if you charge for the app or run ads on it, or ask PandorLabs for a licence. The app works without this folder: it falls back to the other sources and says that no sold price matched.

## `reported.json`: sales reported in the press

68 sales by 55 artists, mostly Indian. Each line is a fact read on the page it links to, last checked on 25 December 2026.

To add one, open the page, read the price there, then add a line:

```
["Artist", ["other spelling"], "Work, year", "painting", "₹2.16 crore", "2026-12", "Auction house", "Publisher", "https://…"]
```

Give the price as the page gives it. Leave a field empty when the page does not say.

## `rolex.json`: median asking prices of 159 Rolex references

- **Source:** Used Rolex Asking Prices by Country, by [Timepiece Hunter](https://timepiecehunter.com), 13 December 2026.
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Listings are added up over the countries. The median is the published worldwide one.
