# Data in this folder

The MIT licence of this repo covers the code. These files keep the terms of their sources.

## `lots/`: sold lots, by maker

- **Source:** [Art and Collectibles Auction Results, May to November 2026](https://huggingface.co/datasets/pandorlabs/art-auction-results), by **PandorLabs ([pandorlabs.com](https://www.pandorlabs.com))**.
- **Licence:** [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). Credit PandorLabs, no commercial use, no changed versions. The dataset was published under CC BY 4.0 on 11 November 2026 and moved to this licence on 14 December 2026. This repo follows the newer, stricter one.
- **What is here:** an excerpt, 24,429 of the 68,467 lots, those with a clearly named maker. Rows and columns are left out and long texts end in "…". Every other value is as published. The name lists (`n`, `k`) are an index to the rows, added for this app.
- **Rebuild:** `python3 scripts/build-lots.py auction_results_2026h1.parquet public/data/lots`
- **Remove it** if you charge for the app or run ads on it, or ask PandorLabs for a licence. The app works without this folder: it falls back to the other sources and says that no sold price matched.

### `lots/top.json`: the highest prices, for Explore

- **What is here:** the 12 highest-priced lots of each of eight kinds (paintings, prints, photographs, sculpture, watches, handbags, jewellery, whisky), taken from the same PandorLabs file, with at most one lot per artist and three per brand. 96 rows. Every value is as published. The app shows the price in your currency and writes all-capital titles in ordinary case; the file keeps the published text.
- **Same licence as the rest of `lots/`.** It sits in this folder so that removing `lots/` removes it too. Explore then shows the other ten categories.
- **Rebuild:** `node scripts/build-explore.mjs`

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

## `explore.json`: AI estimates and pictures for Explore

**Estimates** (`estimates`): 40 items in five kinds: sneakers, coins, comics, LEGO, vinyl.

- **Source:** Google Gemini, asked once in December 2026 for well-known items of each kind with a typical price for a stated condition. They are estimates, not sale prices, and the app marks each one "AI estimate".
- **Checked by hand:** items whose identity or price could not be trusted were left out, and one wrong detail was removed. The prices were not checked against sales. Each item links to sold listings on eBay so that a reader can.
- **Not updated on its own.** `when` holds the month they were made. To refresh, ask again and replace the rows.
- **Later:** coins can take real prices from Numista and vinyl from Discogs. Both need a free key.

### Pictures

`pictures`: 126 pictures from Wikimedia Commons, loaded from Wikimedia when a category is opened. None shows the exact item that was sold or priced. The app labels each one with what it does show (`k` in the file):

- **Illustration** (no `k`): the same work, edition or model.
- **Artist** (`a`), **Creator** (`c`): who made it. Used where the work is still in copyright and has no free picture.
- **Same artist** (`m`), **Same brand** (`b`): another piece by the same maker.

`lot_pictures` maps a word in a lot title to a picture. `maker_pictures` lists the pictures used, in turn, for the other lots of a maker. A picture that does not load is replaced by a card with the maker's name.

| Picture of | Shows | Author | Licence | Source |
|---|---|---|---|---|
| Adam and Eve (Dürer) | the work or model | Albrecht Dürer | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Albrecht_D%C3%BCrer,_Adam_and_Eve,_1504,_Engraving.jpg) |
| Adidas Stan Smith | the work or model | Blunt. | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Adidas_Stan_Smith_wht-blk.jpg) |
| Adidas Yeezy | the work or model | Isaiah979 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Adidas_Yeezy_Boost_%22Oxford_Tan%22.jpg) |
| Air Jordan 1 | the work or model | Mathieu Landretti | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Nike_Air_Jordan.jpg) |
| Air Jordan 1 Banned | the work or model | HI 622 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Air_Jordan_1_Banned.jpg) |
| Alexander Calder | the artist | Carl Van Vechten | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Alexander_Calder_1947_-_Photo_by_Carl_Van_Vechten.jpg) |
| Andy Warhol | the artist | Bernard Gotfryd | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Andy_Warhol_by_Bernard_Gotfryd_1980.png) |
| Anna (coin) | the work or model | AKS.9955 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:1_Indian_Anna.jpg) |
| Audemars Piguet dress watch | the same brand | EMore98 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Audemars_Piguet_dress_watch_in_oro_carica_manuale,_fine_anni_'70.jpg) |
| Audemars Piguet perpetual calendar | the same brand | jcw | CC BY 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Quanti%C3%A8me_perp%C3%A9tuel.jpg) |
| Audemars Piguet Royal Oak | the work or model | EMore98 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Audemars_Piguet_Royal_Oak_Tradition_d%27Excellence_4,_ref._25969,_risalente_al_2004.jpg) |
| Barbara Hepworth | the artist | Geoff Charles | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Barbara_Hepworth,_sculptress_(1569834).jpg) |
| Ben Nicholson | the artist | Mabel Pryde | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Ben_Nicholson_by_Mabel_Pryde.jpg) |
| Birkin bag | the work or model | Yvette Religioso-Ilagan from Philippines | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Pink_Birkin_bag.jpg) |
| Bob Kane | the creator | Unknown | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Bob_Kane_1966_photo.jpg) |
| Breguet Classique | the same brand | Rama | CC BY-SA 3.0 FR | [file page](https://commons.wikimedia.org/wiki/File:Breguet_classique_9067-P4140420-white.jpg) |
| Bulgari necklace | the same brand | Usodesita from Tokyo, Japan | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:BulgariNecklace.jpg) |
| Carl Burgos | the creator | MNMcDaniel 4 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Carl_Burgos_Feb_1950_(cropped).jpg) |
| Cartier linked bracelet | the same brand | Tim Evanson | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Linked_bracelet_-_Cartier_(25891095068).jpg) |
| Cartier Panthère watch | the same brand | Gisling | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Cartier_Panthere_lady's_2_tone_watch.jpg) |
| Cartier Patiala necklace | the same brand | SpeakingArch | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Patiala_Necklace,_1928,_Cartier,_Paris._Part_of_the_Cartier_Exhibition_at_V%26A_Museum.jpg) |
| Cartier Timken necklace | the same brand | Tim Evanson | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Timken_pendant_necklace_-_Cartier_(39674336531).jpg) |
| Chanel 2.55 | the same brand | Liu Wen Cheng | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Chanel_2.55.jpg) |
| Chanel black bag | the same brand | Fettouche Maroua | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Sac_Chanel.jpg) |
| Chanel Classic Flap | the same brand | Stylehouseofbonadeaseo | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Chanel_CLASSIC_Double_Flap_2.55_.jpg) |
| Cindy Sherman | the artist | New Zealand Government, Office of the Governor-General | CC BY 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Cindy_Sherman_(cropped).jpg) |
| Constantin Brancusi | the artist | Edward Steichen | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Edward_Steichen_-_Brancusi.jpg) |
| Cy Twombly | the artist | Unknown | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Cy_Twombly_(Richmond_Times-Dispatch,_1952).jpg) |
| Daft Punk | the artist | Sony Music Entertainment, edited by W.carter | CC BY 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Daft_Punk_in_2013_2-_centered.jpg) |
| Dave Gibbons | the creator | Gage Skidmore | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Dave_Gibbons_by_Gage_Skidmore.jpg) |
| Diego Giacometti | the artist | Giovanni Giacometti | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Portrait_of_Diego_(1919)_-_Giovanni_Giacometti.jpg) |
| Dior Boston bag | the same brand | Queen Bee | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Dior_silver_Boston_bag_Polochon.jpg) |
| Dior red bag | the same brand | Arroser | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Sac_Dior._Expo_Mode_et_sport.jpg) |
| Dior Saddle bag | the work or model | Queen Bee | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Dior-saddle-bag-blue-logo-1.jpg) |
| Donald Judd, boxes in Marfa | another work by the artist | Carol M. Highsmith | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Untitled_box-like_art,_sometimes_called_%22Judd's_cubes,%22_by_%22Minimalist%22_artist_Donald_Judd,_though_he_detested_the_%22minimalist%22_description,_on_the_grounds_of_the_Chinati_Foundation,_or_La_Fundacion_LCCN2014630336.tif) |
| Fiona Staples | the creator | Sergei Scurfield | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Fiona_Staples_(7140619137).jpg) |
| Flowing Hair dollar | the work or model | United States Mint, Smithsonian Institution | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Flowing_hair_dollar.jpeg) |
| Gandhi 10-rupee coin | the work or model | Billjones94 (Yogabrata Chakraborty) | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:A_stunning_toned_silver_10_Rupees_coin_of_India,_showing_the_Bust_of_Mahatma_Gandhi_facing_left.jpg) |
| Gerhard Richter | the artist | Jindřich Nosek (NoJin) | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Gerhard_Richter,_Prague_(2017).jpg) |
| Gerry Conway | the creator | Gage Skidmore | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Gerry_Conway_by_Gage_Skidmore.jpg) |
| Gilbert & George | the artist | Edwardx | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Gilbert%26George02_20231129.jpg) |
| Glenfarclas 105 | the same brand | Andy Mabbett | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Glenfarclas_105_miniature.jpg) |
| Glenfarclas 15 | the same brand | Yoshee | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Glenfarclas_15y_bottle.jpg) |
| Glenfarclas distillery | the same brand | Lungfish83 at English Wikipedia | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Glenfarclas_Visitor_Centre.jpg) |
| Helmut Newton | the artist | Ralf Liebau | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Helmut_Newton_Grave_headshot_crop.jpg) |
| Henri Matisse | the artist | Alvin Langdon Coburn | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Henri_Matisse,_1913,_photograph_by_Alvin_Langdon_Coburn.jpg) |
| Henry Moore | the artist | Allan Warren | CC BY 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Henry_Moore_in_workshop_Allan_Warren_(cropped).jpg) |
| Hermès bag | the same brand | Yvette Religioso-Ilagan from Philippines | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Pink_Birkin_bag.jpg) |
| Highland Park 12 | the same brand | Adrenalin658 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Highland_Park_12_yo_new.png) |
| Highland Park Valkyrie | the same brand | JIP | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Highland_Park_Valkyrie.jpg) |
| Hiroshi Sugimoto | the artist | team art in berlin | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Hiroshi_Sugimoto_Berlin.jpg) |
| Indian 1-rupee coin | the work or model | FlagKBwiki | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Indian_1_rupee_coin_(observe).png) |
| Irving Penn | the artist | Harvey Shaman | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Irving_Penn_(c._1958).jpg) |
| Jackson Pollock | the artist | Hans Namuth | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Jackson_Pollock_by_Hans_Namuth_(cropped).jpg) |
| Jasper Johns | the artist | The White House | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Jasper_Johns,_Medal_of_Freedom,_2011.jpg) |
| Jean-Michel Basquiat | the artist | Galerie Bruno Bischofberger | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Basquiat1984.tif) |
| Jeff Koons | the artist | Bengt Oberger | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Jeff_Koons_01_(3x4_cropped).JPG) |
| Jerry Siegel and Joe Shuster | the creator | Unknown | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Jerry_Siegel_and_Joe_Shuster.jpg) |
| Joan Miró | the artist | Carl Van Vechten | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Portrait_of_Joan_Miro,_Barcelona_1935_June_13.jpg) |
| John Baldessari | the artist | Frédéric de Goldschmidt | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:John_Baldessari_(2009).jpg) |
| Joseph Cornell, The Hotel Eden | another work by the artist | HighlandFacts | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:The_Hotel_Eden_by_Joseph_Cornell_02.jpg) |
| Karuizawa distillery still | the same brand | Komoro no kaze | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:%E6%97%A7%E3%83%A1%E3%83%AB%E3%82%B7%E3%83%A3%E3%83%B3%E3%82%A6%E3%82%A4%E3%82%B9%E3%82%AD%E3%83%BC%E8%92%B8%E7%95%99%E6%89%80%E3%81%AE%E5%88%9D%E4%BB%A3%E3%83%9D%E3%83%83%E3%83%88%E3%82%B9%E3%83%81%E3%83%AB%EF%BC%88%E8%92%B8%E7%95%99%E5%99%A8%EF%BC%89.jpg) |
| Kevin Eastman | the creator | Gage Skidmore | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Kevin_Eastman_by_Gage_Skidmore_2.jpg) |
| La femme aux lilas | the work or model | Pierre-Auguste Renoir | Public domain | [file page](https://commons.wikimedia.org/wiki/File:La_femme_aux_lilas_(Portrait_de_Nini_Lopez)_-_PIERRE-AUGUSTE_RENOIR.jpg) |
| Lalique brooch | the same brand | Kent Wang | CC BY 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Brooch_with_female_head_(Ren%C3%A9_Lalique)_29.jpg) |
| Led Zeppelin | the artist | Atlantic Records | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Led_Zeppelin_-_promotional_image_(1971).jpg) |
| LEGO Fire Brigade | the same brand | InSapphoWeTrust | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Lego_Modular_-_Set_10197_Fire_Brigade_(6963788981).jpg) |
| LEGO flowers | the same brand | Nicolas Teodori | CC BY 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Lego_Flowers_(61291246).jpeg) |
| LEGO gunship | the same brand | Bill Ward | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:BC_20141004-0098_(15295258967).jpg) |
| LEGO Millennium Falcon | the work or model | Cappo80 | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Millennium_falcon_lego.jpg) |
| LEGO R2-D2 | the same brand | Bill Ward | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:BC_20141004-0271_(15294587128).jpg) |
| LEGO Saturn V | the work or model | Legoktm | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Lego_Saturn_V_rocket.jpg) |
| LEGO Statue of Liberty | the work or model | Petersnw | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Statue_of_Liberty_Lego.jpg) |
| LEGO X-wing | the same brand | Pascal from Heidelberg, Germany | CC0 | [file page](https://commons.wikimedia.org/wiki/File:BrickCon_2016_(29508138903).jpg) |
| Len Wein | the creator | Alan Light | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Len_Wein_(1118250470)_(cropped).jpg) |
| Lincoln cent | the work or model | United States Mint | Public domain | [file page](https://commons.wikimedia.org/wiki/File:US_One_Cent_Obv.png) |
| Louis Comfort Tiffany necklace | the same brand | Louis Comfort Tiffany (piece), The Met (photo) | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Necklace_MET_46.168.1.jpg) |
| Louis Vuitton Bucket | the same brand | MelodeeMay | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Louis_Vuitton_Bucket_GM_Large_Shoulder_Bag_%E2%80%93_Preowned4u.jpg) |
| Louis Vuitton Louise | the same brand | Stylehouseofbonadeaseo | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Louis_Vuitton_Louise_Bag.jpg) |
| Louis Vuitton white bag | the same brand | HM Revenue & Customs | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Op_Gemini_-_Louis_Vuitton_bag_(12517670914).jpg) |
| Macallan 12, 15 and 18 | the same brand | Ssu | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Macallan_whisky,_12-15-18_years.jpg) |
| Macallan Amber | the same brand | JIP | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Macallan_Amber_Scotch_whisky.jpg) |
| Macallan Fine Oak | the same brand | Karin Langner-Bahmann | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:CRW_4088_Macallan.jpg) |
| Marcel Duchamp | the artist | Unknown | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Marcel_Duchamp_01.jpg) |
| Mark Rothko | the artist | Consuelo Kanaga | No known restrictions | [file page](https://commons.wikimedia.org/wiki/File:Consuelo_Kanaga,_Mark_Rothko,_Yorktown_Heights,_ca._1949.jpg) |
| Michelangelo Pistoletto | the artist | studio international | CC BY 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Michelangelo_Pistoletto,_Blenheim_Palace,14_September_2016.jpg) |
| Migrant Mother | the work or model | Dorothea Lange | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Lange-MigrantMother02.jpg) |
| Morgan dollar | the work or model | Brandon Grossardt for the coin image. George T. Morgan for the coin design. | Public domain | [file page](https://commons.wikimedia.org/wiki/File:1879S_Morgan_Dollar_NGC_MS67plus_Obverse.png) |
| Nike Air Force 1 | the work or model | HI 622 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Nike_air_Force_1_white_on_white.jpg) |
| Nike Air Yeezy | the work or model | Ian M. Hundiak | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Yeezy_Samples.jpg) |
| Nike Dunk | the work or model | LeDroider | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Panda_Nike_Dunk.jpg) |
| Nike Mag | the work or model | Phillip Pessar | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Nike_mag_flight_club.jpg) |
| Nirvana | the artist | P.B. Rage from USA | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Nirvana_around_1992_(high_quality).jpg) |
| Pablo Picasso | the artist | Ricard Canals i Llambí | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Pablo_Picasso,_1904,_Paris,_photograph_by_Ricard_Canals_i_Llamb%C3%AD.jpg) |
| Patek Philippe Calatrava 3944 | the same brand | Jeff Muscato | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Calatrava1.jpg) |
| Patek Philippe Calatrava 5055 | the same brand | EMore98 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Patek_Philippe_Calatrava_ref._5055.jpg) |
| Patek Philippe Nautilus | the work or model | Patek Philippe SA | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Patek-Philippe-Nautilus-5711-1A-010-1.jpg) |
| Peace dollar | the work or model | US Mint (coin), National Numismatic Collection (photograph by Jaclyn Nash) | Public domain | [file page](https://commons.wikimedia.org/wiki/File:NNC-US-1921-1$-Peace_dollar.jpg) |
| Piet Mondrian | the artist | Unknown | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Piet_Mondriaan.jpg) |
| Plum Garden at Kameido | the work or model | Utagawa Hiroshige | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Plum_garden_at_Kameido_(Kameido_umeyashiki)_(CBL_J_2693).jpg) |
| Puma Suede | the work or model | LeDroider | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Puma_Suede.jpg) |
| R.D. Burman | the artist | Aditijain | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Rahul_Dev_Burman.jpg) |
| Richard Avedon | the artist | blaze6t9 | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Richard_Avedon_2004.jpg) |
| Richard Mille RM 030 | the same brand | Y.Leclercq | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:RM_030_Automatic.jpg) |
| Richard Prince | the artist | Drpaluga at English Wikipedia | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Richard_prince.jpg) |
| Robert Kirkman | the creator | Gage Skidmore | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Robert_Kirkman_by_Gage_Skidmore_5.jpg) |
| Rolex Sea-Dweller | the work or model | John Torcasio | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Rolex_Sea_Dweller_16600.jpg) |
| Rolex Submariner | the work or model | FrankWilliams | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Rolex-Submariner.jpg) |
| Roy Lichtenstein | the artist | Bernard Gotfryd | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Roy_Lichtenstein,_painter_1969_(cropped).jpg) |
| Saint-Gaudens double eagle | the work or model | US Mint (coin), National Numismatic Collection (photograph by Jaclyn Nash) | Public domain | [file page](https://commons.wikimedia.org/wiki/File:NNC-US-1907-G$20-Saint_Gaudens_(Arabic).jpg) |
| Sebastião Salgado | the artist | Fernando Frazão, Agência Brasil | CC BY 3.0 BR | [file page](https://commons.wikimedia.org/wiki/File:Sebasti%C3%A3o_Salgado_(cropped).jpg) |
| Springbank 15 | the same brand | Unknown | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Springbank_aged15y.jpg) |
| Springbank 15, older bottle | the same brand | BjörnR | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Springbank15yo_s.jpg) |
| The Beatles | the artist | Dezo Hoffmann, Capitol Records | Public domain | [file page](https://commons.wikimedia.org/wiki/File:The_Beatles_1963_Dezo_Hoffman_Capitol_Records_press_photo_2.jpg) |
| The Dark Side of the Moon record | the work or model | KarleHorn | CC BY 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Label_Pink_Floyd_Dark.JPG) |
| The Great Wave off Kanagawa | the work or model | Katsushika Hokusai | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Tsunami_by_hokusai_19th_century.jpg) |
| The Three Trees | the work or model | Rembrandt | Public domain | [file page](https://commons.wikimedia.org/wiki/File:The_Three_Trees_by_Rembrandt_Rijksmuseum_Amsterdam_RP-P-OB-444.jpg) |
| The Witches' Sabbath | the work or model | Hans Baldung Grien | CC0 | [file page](https://commons.wikimedia.org/wiki/File:The_Witches'_Sabbath_MET_MM16375.jpg) |
| Tiffany brooch | the same brand | Walters Art Museum | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Tiffany_and_Company_-_Egyptianizing_Brooch_-_Walters_571482.jpg) |
| Tiffany pendant necklace | the same brand | Walters Art Museum | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Tiffany_and_Company_-_Pendant_Necklace_-_Walters_572168.jpg) |
| Two Women on the Shore | the work or model | Edvard Munch | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Two_Women_on_the_Shore_MET_DP827878.jpg) |
| Van Cleef & Arpels Amenta necklace | the same brand | AmberLocket | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Van_Cleef_%26_Arpels_Amenta_Necklace.jpg) |
| Van Cleef & Arpels loop bracelet | the same brand | Tim Evanson | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Loop_bracelet_-_Van_Cleef_and_Arpels_(39055602034).jpg) |
| Van Cleef & Arpels ruby necklace | the same brand | Tim Evanson | CC BY-SA 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Ruby_necklace_-_Van_Cleef_and_Arpels_(38965252754).jpg) |
| Wind Fire | the work or model | Edward Steichen | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Steichen_-_wind_fire_-_Th%C3%A9r%C3%A8se_Duncan_on_the_Acropolis,_1921.jpg) |
| Yamazaki | the same brand | 4028mdk09 | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Yamazaki_Single_Malt_Whisky.JPG) |

Cards for Yu-Gi-Oh! show no picture: YGOPRODeck asks that its images are not linked to from other sites.

## Sample photos

The photos in `public/samples`, shown with the saved sample results. Resized; nothing else was changed.

| Sample | Photo | Author | Licence |
|---|---|---|---|
| Art print | *The Starry Night*, 1889 | Vincent van Gogh | Public domain |
| Watch | [Rolex Submariner](https://commons.wikimedia.org/wiki/File:Rolex-Submariner.jpg) | FrankWilliams | Public domain |
| Coin | [1879-S Morgan dollar](https://commons.wikimedia.org/wiki/File:1879S_Morgan_Dollar_NGC_MS67plus_Obverse.png) | Brandon Grossardt (photo), George T. Morgan (coin) | Public domain |
| Trading card | [Christy Mathewson, T206, about 1910](https://commons.wikimedia.org/wiki/File:Christy_Mathewson,_New_York_Giants,_ca._1910.jpg) | American Tobacco Company, Library of Congress | Public domain in the United States |
