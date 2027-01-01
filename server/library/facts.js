import { bothWays, flip, merge, pairs, table } from "./core.js";

const school = (subject, grade, title, rows, ask, extra = {}) =>
  table({ level: "maktab", subject, grade, title, rows, ask, description: `${grade}-sinf, ${subject.toLowerCase()}.`, explain: (a, b) => `${a} — ${b}`, ...extra });

/** Ikki yo'nalish bitta viktorinada. */
const schoolBoth = (subject, grade, title, rows, ask, askBack, extra = {}) =>
  bothWays({ level: "maktab", subject, grade, title, rows, ask, askBack, description: `${grade}-sinf, ${subject.toLowerCase()}.`, ...extra });

const lower = (text) => text[0].toLowerCase() + text.slice(1);

// Poytaxt va qit'a. Ikki qit'ada joylashgan davlatlar "-" bilan: qit'a savoliga kirmaydi.
const COUNTRIES = `O'zbekiston|Toshkent|Osiyo
Qozog'iston|Ostona|-
Qirg'iziston|Bishkek|Osiyo
Tojikiston|Dushanbe|Osiyo
Turkmaniston|Ashxobod|Osiyo
Afg'oniston|Kobul|Osiyo
Eron|Tehron|Osiyo
Iroq|Bag'dod|Osiyo
Pokiston|Islomobod|Osiyo
Hindiston|Nyu-Dehli|Osiyo
Bangladesh|Dakka|Osiyo
Nepal|Katmandu|Osiyo
Xitoy|Pekin|Osiyo
Mongoliya|Ulan-Bator|Osiyo
Yaponiya|Tokio|Osiyo
Janubiy Koreya|Seul|Osiyo
Shimoliy Koreya|Pxenyan|Osiyo
Vyetnam|Xanoy|Osiyo
Laos|Vyentyan|Osiyo
Kambodja|Pnompen|Osiyo
Tailand|Bangkok|Osiyo
Malayziya|Kuala-Lumpur|Osiyo
Filippin|Manila|Osiyo
Saudiya Arabistoni|Ar-Riyod|Osiyo
Qatar|Doha|Osiyo
Ummon|Maskat|Osiyo
Iordaniya|Ammon|Osiyo
Livan|Bayrut|Osiyo
Suriya|Damashq|Osiyo
Bahrayn|Manama|Osiyo
Turkiya|Anqara|-
Ozarbayjon|Boku|-
Gruziya|Tbilisi|-
Armaniston|Yerevan|-
Rossiya|Moskva|-
Ukraina|Kiyev|Yevropa
Belarus|Minsk|Yevropa
Polsha|Varshava|Yevropa
Germaniya|Berlin|Yevropa
Fransiya|Parij|Yevropa
Buyuk Britaniya|London|Yevropa
Irlandiya|Dublin|Yevropa
Italiya|Rim|Yevropa
Ispaniya|Madrid|Yevropa
Portugaliya|Lissabon|Yevropa
Gretsiya|Afina|Yevropa
Avstriya|Vena|Yevropa
Shveysariya|Bern|Yevropa
Belgiya|Bryussel|Yevropa
Niderlandiya|Amsterdam|Yevropa
Daniya|Kopengagen|Yevropa
Shvetsiya|Stokgolm|Yevropa
Norvegiya|Oslo|Yevropa
Finlandiya|Xelsinki|Yevropa
Islandiya|Reykyavik|Yevropa
Estoniya|Tallin|Yevropa
Latviya|Riga|Yevropa
Litva|Vilnyus|Yevropa
Chexiya|Praga|Yevropa
Slovakiya|Bratislava|Yevropa
Vengriya|Budapesht|Yevropa
Ruminiya|Buxarest|Yevropa
Bolgariya|Sofiya|Yevropa
Serbiya|Belgrad|Yevropa
Xorvatiya|Zagreb|Yevropa
Sloveniya|Lyublyana|Yevropa
Albaniya|Tirana|Yevropa
Moldova|Kishinyov|Yevropa
Misr|Qohira|-
Liviya|Tripoli|Afrika
Tunis Respublikasi|Tunis shahri|Afrika
Marokash|Rabot|Afrika
Sudan|Xartum|Afrika
Efiopiya|Addis-Abeba|Afrika
Keniya|Nayrobi|Afrika
Nigeriya|Abuja|Afrika
Gana|Akkra|Afrika
Senegal|Dakar|Afrika
Mali|Bamako|Afrika
Angola|Luanda|Afrika
Zambiya|Lusaka|Afrika
Zimbabve|Xarare|Afrika
Namibiya|Vindxuk|Afrika
Madagaskar|Antananarivu|Afrika
Uganda|Kampala|Afrika
Somali|Mogadisho|Afrika
AQSh|Vashington|Shimoliy Amerika
Kanada|Ottava|Shimoliy Amerika
Meksika|Mexiko|Shimoliy Amerika
Kuba|Gavana|Shimoliy Amerika
Yamayka|Kingston|Shimoliy Amerika
Kosta-Rika|San-Xose|Shimoliy Amerika
Nikaragua|Managua|Shimoliy Amerika
Gonduras|Tegusigalpa|Shimoliy Amerika
Braziliya|Brazilia|Janubiy Amerika
Argentina|Buenos-Ayres|Janubiy Amerika
Chili|Santyago|Janubiy Amerika
Peru|Lima|Janubiy Amerika
Kolumbiya|Bogota|Janubiy Amerika
Venesuela|Karakas|Janubiy Amerika
Ekvador|Kito|Janubiy Amerika
Urugvay|Montevideo|Janubiy Amerika
Paragvay|Asunson|Janubiy Amerika
Avstraliya|Kanberra|Avstraliya va Okeaniya
Yangi Zelandiya|Vellington|Avstraliya va Okeaniya
Fiji|Suva|Avstraliya va Okeaniya
Papua — Yangi Gvineya|Port-Morsbi|Avstraliya va Okeaniya`.split("\n").map((l) => l.split("|"));
const CAPITALS = COUNTRIES.map(([c, k]) => [c, k]);
const CONTINENTS = COUNTRIES.filter(([, , q]) => q !== "-").map(([c, , q]) => [c, q]);

const CURRENCIES = pairs(`O'zbekiston = so'm
Qozog'iston = tenge
Qirg'iziston = som
Tojikiston = somoniy
Turkmaniston = manat
Afg'oniston = afg'oni
Eron = rial
Hindiston = rupiya
Bangladesh = taka
Xitoy = yuan
Yaponiya = iyena
Janubiy Koreya = von
Vyetnam = dong
Tailand = bat
Malayziya = ringgit
Mongoliya = tugrik
Turkiya = lira
Gruziya = lari
Armaniston = dram
Rossiya = rubl
Ukraina = grivna
Polsha = zlotiy
Buyuk Britaniya = funt sterling
Germaniya = yevro
Vengriya = forint
Shveysariya = frank
Daniya = krona
AQSh = dollar
Meksika = peso
Braziliya = real`);
const REGIONS = pairs(`Qo'qon = Farg'ona viloyati
Marg'ilon = Farg'ona viloyati
Zarafshon = Navoiy viloyati
Uchquduq = Navoiy viloyati
Shahrisabz = Qashqadaryo viloyati
Qarshi = Qashqadaryo viloyati
Termiz = Surxondaryo viloyati
Denov = Surxondaryo viloyati
Boysun = Surxondaryo viloyati
Xiva = Xorazm viloyati
Urganch = Xorazm viloyati
Chirchiq = Toshkent viloyati
Angren = Toshkent viloyati
Olmaliq = Toshkent viloyati
Nurafshon = Toshkent viloyati
Kattaqo'rg'on = Samarqand viloyati
Urgut = Samarqand viloyati
G'ijduvon = Buxoro viloyati
Kogon = Buxoro viloyati
Asaka = Andijon viloyati
Shahrixon = Andijon viloyati
Chust = Namangan viloyati
Pop = Namangan viloyati
Yangiyer = Sirdaryo viloyati
Guliston = Sirdaryo viloyati
Zomin = Jizzax viloyati
G'allaorol = Jizzax viloyati
Nukus = Qoraqalpog'iston Respublikasi
Mo'ynoq = Qoraqalpog'iston Respublikasi
Qo'ng'irot = Qoraqalpog'iston Respublikasi`);
// Savol | to'g'ri javob | bir turdagi uchta noto'g'ri javob.
const GEO_FACTS = `Dunyodagi eng katta okean|Tinch okeani|Atlantika okeani|Hind okeani|Shimoliy Muz okeani
Dunyodagi eng baland cho'qqi|Jomolungma (Everest)|Chogori (K2)|Elbrus|Monblan
Dunyodagi eng chuqur ko'l|Baykal|Viktoriya|Issiqko'l|Balxash
Maydoni eng katta davlat|Rossiya|Kanada|Xitoy|AQSh
Maydoni eng kichik davlat|Vatikan|Monako|San-Marino|Malta
Dunyodagi eng katta orol|Grenlandiya|Madagaskar|Kalimantan|Yangi Gvineya
Eng katta materik|Yevrosiyo|Afrika|Shimoliy Amerika|Antarktida
Eng kichik materik|Avstraliya|Antarktida|Janubiy Amerika|Afrika
Eng sovuq materik|Antarktida|Yevrosiyo|Shimoliy Amerika|Avstraliya
Dunyodagi eng katta issiq cho'l|Sahroi Kabir|Qizilqum|Gobi|Qoraqum
Eng chuqur okean cho'kmasi|Mariana cho'kmasi|Puerto-Riko cho'kmasi|Yava cho'kmasi|Tonga cho'kmasi
Dunyodagi eng katta ko'l|Kaspiy|Baykal|Viktoriya|Orol
Dunyodagi eng baland sharshara|Anxel|Niagara|Viktoriya sharsharasi|Iguasu
Yevropa va Osiyo chegarasidagi tog'lar|Ural|Alp|Himolay|And
Afrikaning eng baland tog'i|Kilimanjaro|Elbrus|Monblan|Akonkagua
Janubiy Amerikaning eng uzun tog' tizmasi|And|Kordilyera|Alp|Ural
O'rta Osiyodagi eng sersuv daryo|Amudaryo|Sirdaryo|Zarafshon|Chu
Londondan oqib o'tuvchi daryo|Temza|Sena|Dunay|Reyn
Parijdan oqib o'tuvchi daryo|Sena|Temza|Volga|Dunay
Qohiradan oqib o'tuvchi daryo|Nil|Kongo|Niger|Zambezi
Eng kichik okean|Shimoliy Muz okeani|Hind okeani|Atlantika okeani|Tinch okeani
Dunyodagi eng katta yarimorol|Arabiston yarimoroli|Skandinaviya yarimoroli|Bolqon yarimoroli|Kamchatka yarimoroli
Rimdan oqib o'tuvchi daryo|Tibr|Sena|Temza|Dunay
Venadan oqib o'tuvchi daryo|Dunay|Volga|Temza|Sena
Atmosferaning eng quyi qatlami|Troposfera|Stratosfera|Mezosfera|Termosfera`.split("\n").map((l) => l.split("|"));

const ELEMENTS = `Vodorod|H|1
Geliy|He|2
Litiy|Li|3
Berilliy|Be|4
Bor|B|5
Uglerod|C|6
Azot|N|7
Kislorod|O|8
Ftor|F|9
Neon|Ne|10
Natriy|Na|11
Magniy|Mg|12
Alyuminiy|Al|13
Kremniy|Si|14
Fosfor|P|15
Oltingugurt|S|16
Xlor|Cl|17
Argon|Ar|18
Kaliy|K|19
Kalsiy|Ca|20
Titan|Ti|22
Xrom|Cr|24
Marganes|Mn|25
Temir|Fe|26
Kobalt|Co|27
Nikel|Ni|28
Mis|Cu|29
Rux|Zn|30
Mishyak|As|33
Brom|Br|35
Kumush|Ag|47
Qalay|Sn|50
Yod|I|53
Bariy|Ba|56
Volfram|W|74
Platina|Pt|78
Oltin|Au|79
Simob|Hg|80
Qo'rg'oshin|Pb|82
Uran|U|92`.split("\n").map((l) => l.split("|"));
const FORMULAS = pairs(`Suv = H₂O
Osh tuzi (natriy xlorid) = NaCl
Karbonat angidrid = CO₂
Is gazi = CO
Ammiak = NH₃
Metan = CH₄
Xlorid kislota = HCl
Sulfat kislota = H₂SO₄
Nitrat kislota = HNO₃
Fosfat kislota = H₃PO₄
Natriy gidroksid = NaOH
Kaliy gidroksid = KOH
Kalsiy gidroksid = Ca(OH)₂
Kalsiy karbonat = CaCO₃
Ichimlik sodasi = NaHCO₃
Kalsiy oksid = CaO
Magniy oksid = MgO
Alyuminiy oksid = Al₂O₃
Temir(III) oksid = Fe₂O₃
Mis(II) sulfat = CuSO₄
Vodorod peroksid = H₂O₂
Vodorod sulfid = H₂S
Oltingugurt(IV) oksid = SO₂
Ozon = O₃
Etil spirti = C₂H₅OH
Sirka kislota = CH₃COOH
Glyukoza = C₆H₁₂O₆
Benzol = C₆H₆
Asetilen = C₂H₂
Etilen = C₂H₄`);

const HISTORY_UZ = pairs(`Beruniyning tug'ilishi = 973
Ibn Sinoning tug'ilishi = 980
Dandanakon jangi = 1040
Mo'g'ullarning Buxoroni egallashi = 1220
Jaloliddin Manguberdining vafoti = 1231
Amir Temurning tug'ilishi = 1336
Amir Temurning hokimiyat tepasiga kelishi = 1370
Anqara jangi = 1402
Amir Temurning vafoti = 1405
Ulug'bekning tug'ilishi = 1394
Ulug'bekning vafoti = 1449
Alisher Navoiyning tug'ilishi = 1441
Alisher Navoiyning vafoti = 1501
Boburning tug'ilishi = 1483
Panipat jangi (Bobur g'alabasi) = 1526
Boburning vafoti = 1530
Shayboniyxonning Marv yaqinida halok bo'lishi = 1510
Toshkentning Rossiya imperiyasi tomonidan bosib olinishi = 1865
Turkiston general-gubernatorligining tuzilishi = 1867
Qo'qon xonligining tugatilishi = 1876
Jizzax qo'zg'oloni = 1916
O'zbekiston SSRning tuzilishi = 1924
Kuchli Toshkent zilzilasi = 1966
Toshkent metrosining ochilishi = 1977
O'zbek tiliga davlat tili maqomi berilishi = 1989
O'zbekiston mustaqilligining e'lon qilinishi = 1991
O'zbekiston Konstitutsiyasining qabul qilinishi = 1992
So'mning milliy valyuta sifatida muomalaga kiritilishi = 1994`);
const HISTORY_WORLD = pairs(`G'arbiy Rim imperiyasining qulashi = 476
Buyuk erkinlik xartiyasi (Magna Carta) = 1215
Konstantinopolning usmonlilar tomonidan olinishi = 1453
Kolumbning Amerikaga yetib borishi = 1492
Martin Lyuterning 95 tezisi = 1517
Magellan ekspeditsiyasining boshlanishi = 1519
Nyutonning "Asoslar" (Principia) asari nashri = 1687
AQSh Mustaqillik deklaratsiyasi = 1776
Buyuk fransuz inqilobining boshlanishi = 1789
Trafalgar jangi = 1805
Borodino jangi = 1812
Vaterloo jangi = 1815
Rossiyada krepostnoylik huquqining bekor qilinishi = 1861
Yaponiyada Meydzi tiklanishi = 1868
Suvaysh kanalining ochilishi = 1869
Germaniyaning birlashishi = 1871
Eyfel minorasining ochilishi = 1889
Birinchi zamonaviy Olimpiya o'yinlari = 1896
Aka-uka Raytlarning birinchi parvozi = 1903
"Titanik"ning halokati = 1912
Birinchi jahon urushining boshlanishi = 1914
Birinchi jahon urushining tugashi = 1918
SSSRning tuzilishi = 1922
Penitsillinning kashf etilishi = 1928
Ikkinchi jahon urushining boshlanishi = 1939
Birlashgan Millatlar Tashkilotining tuzilishi = 1945
Hindiston mustaqilligi = 1947
Xitoy Xalq Respublikasining e'lon qilinishi = 1949
Koreya urushining boshlanishi = 1950
DNK tuzilishining kashf etilishi = 1953
Birinchi sun'iy yo'ldoshning uchirilishi = 1957
Gagarinning koinotga parvozi = 1961
Karib inqirozi = 1962
Insonning Oyga ilk qadami = 1969
Eron islom inqilobi = 1979
Chernobil halokati = 1986
Berlin devorining qulashi = 1989
SSSRning parchalanishi = 1991
Nelson Mandelaning prezident bo'lishi = 1994
Yevro naqd pulining muomalaga kiritilishi = 2002`);
const nearYears = (r, a) => r.shuffle([-12, -9, -7, -5, -3, 3, 4, 6, 8, 11]).map((d) => Number(a) + d);

const WORKS = pairs(`O'tkan kunlar = Abdulla Qodiriy
Mehrobdan chayon = Abdulla Qodiriy
Kecha va kunduz = Cho'lpon
Qutlug' qon = Oybek
Navoiy (roman) = Oybek
Sarob = Abdulla Qahhor
Shum bola = G'afur G'ulom
Yodgor = G'afur G'ulom
Xamsa ("Farhod va Shirin", "Layli va Majnun") = Alisher Navoiy
Mahbub ul-qulub = Alisher Navoiy
Boburnoma = Zahiriddin Muhammad Bobur
Yulduzli tunlar = Pirimqul Qodirov
Dunyoning ishlari = O'tkir Hoshimov
Ikki eshik orasi = O'tkir Hoshimov
Ufq (trilogiya) = Said Ahmad
Kelinlar qo'zg'oloni = Said Ahmad
Sariq devni minib = Xudoyberdi To'xtaboyev
Padarkush = Mahmudxo'ja Behbudiy
Qutadg'u bilig = Yusuf Xos Hojib
Devonu lug'otit turk = Mahmud Koshg'ariy
Hibat ul-haqoyiq = Ahmad Yugnakiy
Shajarayi turk = Abulg'ozi Bahodirxon
Boy ila xizmatchi = Hamza Hakimzoda Niyoziy
Mirzo Ulug'bek (tragediya) = Maqsud Shayxzoda
Shaytanat = Tohir Malik
Otamdan qolgan dalalar = Tog'ay Murod
Oq kema = Chingiz Aytmatov
Jamila = Chingiz Aytmatov
Hamlet = Uilyam Shekspir
Romeo va Julyetta = Uilyam Shekspir
Don Kixot = Migel de Servantes
Urush va tinchlik = Lev Tolstoy
Anna Karenina = Lev Tolstoy
Jinoyat va jazo = Fyodor Dostoyevskiy
Yevgeniy Onegin = Aleksandr Pushkin
Kapitan qizi = Aleksandr Pushkin
Revizor = Nikolay Gogol
O'lik jonlar = Nikolay Gogol
Robinzon Kruzo = Daniel Defo
Gulliverning sayohatlari = Jonatan Svift
Tom Soyerning sarguzashtlari = Mark Tven
Kichkina shahzoda = Antuan de Sent-Ekzyuperi
Chol va dengiz = Ernest Xeminguey
Martin Iden = Jek London
Faust = Iogann Volfgang Gyote
Iliada = Gomer
Ilohiy komediya = Dante Aligyeri
Dekameron = Jovanni Bokkachcho
Shohnoma = Abulqosim Firdavsiy
Guliston = Sa'diy Sheroziy
Parij Bibi Maryam ibodatxonasi = Viktor Gyugo
Metamorfoza (Evrilish) = Frans Kafka`);
const LIT_TERMS = pairs(`Tashbeh = Bir narsani boshqasiga o'xshatish
Mubolag'a = Tasvirni bo'rttirib, kuchaytirib ko'rsatish
Istiora = O'xshashlik asosida ma'no ko'chirish
Tashxis = Jonsiz narsaga insonga xos xususiyat berish
Tazod = Zid ma'noli so'zlarni qarshi qo'yish
Radif = Qofiyadan keyin aynan takrorlanuvchi so'z
Qofiya = Misralar oxiridagi ohangdosh so'zlar
Bayt = Ikki misradan iborat she'r bo'lagi
Ruboiy = To'rt misrali, tugal falsafiy fikrli she'r
Epigraf = Asar yoki bob boshida keltirilgan iqtibos
Monolog = Qahramonning yakka nutqi
Dialog = Ikki qahramonning o'zaro suhbati
Peyzaj = Asardagi tabiat tasviri
Portret = Qahramon tashqi qiyofasining tasviri
Kulminatsiya = Voqealar rivojining eng yuqori nuqtasi
Tugun = Asosiy ziddiyat boshlanadigan voqea
Masal = Majoziy qahramonli, ibratli qisqa asar
Doston = Xalq og'zaki ijodidagi yirik epik asar
Tuyuq = Tajnis (shakldosh so'z) asosidagi to'rtlik
Komediya = Kulgiga asoslangan sahna asari`);

const ANIMALS = pairs(`Kit = sutemizuvchi
Delfin = sutemizuvchi
Ko'rshapalak = sutemizuvchi
Fil = sutemizuvchi
Bo'ri = sutemizuvchi
Kenguru = sutemizuvchi
Tyulen = sutemizuvchi
Pingvin = qush
Burgut = qush
Tuyaqush = qush
Laylak = qush
Qaldirg'och = qush
Boyo'g'li = qush
Tovuq = qush
Timsoh = sudralib yuruvchi
Toshbaqa = sudralib yuruvchi
Kaltakesak = sudralib yuruvchi
Kobra = sudralib yuruvchi
Echkemar = sudralib yuruvchi
Xameleon = sudralib yuruvchi
Baqa = suvda ham quruqlikda yashovchi
Triton = suvda ham quruqlikda yashovchi
Salamandra = suvda ham quruqlikda yashovchi
Akula = baliq
Zog'ora baliq = baliq
Laqqa = baliq
Skat = baliq
Dengiz oti = baliq
Asalari = hasharot
Chumoli = hasharot
Kapalak = hasharot
Ninachi = hasharot
Chigirtka = hasharot
Pashsha = hasharot
O'rgimchak = o'rgimchaksimon
Chayon = o'rgimchaksimon
Kana = o'rgimchaksimon
Qisqichbaqa = qisqichbaqasimon
Krevetka = qisqichbaqasimon
Omar = qisqichbaqasimon`);
const ORGANS = pairs(`Yurak = Qonni tomirlar bo'ylab haydaydi
O'pka = Gaz almashinuvini ta'minlaydi
Buyrak = Qonni filtrlab, siydik hosil qiladi
Jigar = O't ishlab chiqaradi, zararli moddalarni zararsizlantiradi
Oshqozon = Ovqatni kislotali shira bilan hazm qiladi
Ingichka ichak = Ozuqa moddalarni qonga so'radi
Yo'g'on ichak = Asosan suvni so'radi
Oshqozon osti bezi = Insulin va hazm shirasini ishlab chiqaradi
Miya po'stlog'i = Oliy asab faoliyati: tafakkur va nutqni boshqaradi
Miyacha = Muvozanat va harakat uyg'unligini boshqaradi
Uzunchoq miya = Nafas va yurak urishini boshqaradi
Qalqonsimon bez = Yodli gormonlar ishlab chiqaradi
Diafragma = Asosiy nafas mushagi
Teri = Tanani tashqi ta'sirdan himoya qiladi
To'r parda = Yorug'likni qabul qiladi
Ichki quloq chig'anog'i = Tovushni sezadi`);
const CELL = pairs(`Mitoxondriya = Hujayrani energiya (ATF) bilan ta'minlaydi
Xloroplast = Fotosintez o'tadigan organoid
Ribosoma = Oqsil sintez qiladi
Yadro = Irsiy axborotni saqlaydi va hujayrani boshqaradi
Lizosoma = Moddalarni fermentlar bilan parchalaydi
Hujayra membranasi = Moddalarni tanlab o'tkazadi
Vakuola = O'simlik hujayrasida shira to'playdi
Golji majmuasi = Moddalarni saralab, qadoqlaydi
Sitoplazma = Organoidlar joylashgan ichki suyuq muhit
Hujayra devori = O'simlik hujayrasiga mustahkam shakl beradi
Xromosoma = DNKni tashuvchi tuzilma
Endoplazmatik to'r = Moddalarni tashuvchi kanallar tizimi`);
const BIO_TERMS = pairs(`Fotosintez = Yorug'lik yordamida organik modda hosil qilish
Nafas olish = Organik moddani oksidlab, energiya ajratish
Mitoz = Ikkita bir xil hujayra hosil qiluvchi bo'linish
Meyoz = Jinsiy hujayralar hosil qiluvchi bo'linish
Gen = Bitta belgini belgilovchi DNK bo'lagi
Genotip = Organizm genlarining majmuasi
Fenotip = Organizmning tashqi va ichki belgilari majmuasi
Mutatsiya = Irsiy materialning to'satdan o'zgarishi
Ekotizim = Tirik organizmlar va muhitning birligi
Biosfera = Yerning hayot tarqalgan qobig'i
Populyatsiya = Bir hududdagi bir tur vakillari
Simbioz = Ikki turning o'zaro foydali hamkorligi
Parazitlik = Boshqa organizm hisobiga yashash
Avtotrof = Organik moddani o'zi hosil qiluvchi organizm
Geterotrof = Tayyor organik modda bilan oziqlanuvchi organizm
Produtsent = Oziq zanjirining boshidagi yashil o'simlik
Redutsent = Organik qoldiqlarni parchalovchi organizm
Metabolizm = Organizmdagi moddalar almashinuvi
Gomeostaz = Ichki muhitning nisbiy doimiyligi
Immunitet = Organizmning kasallikka chidamliligi
Refleks = Ta'sirotga asab tizimi orqali javob
Gormon = Ichki sekretsiya bezi ajratadigan modda
Ferment = Reaksiyani tezlashtiruvchi oqsil
Transpiratsiya = Barg orqali suv bug'lanishi`);

const DEVICES = pairs(`Protsessor = Amallarni bajaradi va kompyuterni boshqaradi
Operativ xotira = Ishlab turgan dastur ma'lumotini vaqtincha saqlaydi
SSD disk = Ma'lumotni tok o'chganda ham saqlaydi
Monitor = Tasvirni ekranga chiqaradi
Klaviatura = Matn va buyruqlarni kiritadi
Skaner = Qog'ozdagi tasvirni kompyuterga kiritadi
Printer = Ma'lumotni qog'ozga chiqaradi
Router = Qurilmalarni tarmoqqa ulaydi
Mikrofon = Tovushni kompyuterga kiritadi
Veb-kamera = Videoni kompyuterga kiritadi
Videokarta = Grafik tasvirni hisoblab chiqadi
Quvvat bloki = Qismlarni elektr toki bilan ta'minlaydi`);
const EXCEL = pairs(`SUM = Sonlar yig'indisini hisoblaydi
AVERAGE = O'rta arifmetik qiymatni hisoblaydi
MAX = Eng katta qiymatni topadi
MIN = Eng kichik qiymatni topadi
COUNT = Sonli kataklar sonini hisoblaydi
IF = Shartga qarab ikki natijadan birini beradi
ROUND = Sonni yaxlitlaydi
CONCATENATE = Matnlarni birlashtiradi
LEN = Matndagi belgilar sonini topadi
TODAY = Bugungi sanani chiqaradi
SQRT = Kvadrat ildizni hisoblaydi
COUNTIF = Shartga mos kataklarni sanaydi`);

const PHYS_UNITS = pairs(`Kuch = nyuton (N)
Bosim = paskal (Pa)
Energiya va ish = joul (J)
Quvvat = vatt (W)
Tok kuchi = amper (A)
Elektr kuchlanish = volt (V)
Elektr qarshilik = om (Ω)
Elektr zaryadi = kulon (C)
Elektr sig'imi = farad (F)
Chastota = gers (Hz)
Magnit induksiya = tesla (T)
Induktivlik = genri (H)
Yorug'lik kuchi = kandela (cd)
Termodinamik harorat = kelvin (K)
Modda miqdori = mol`);
const INSTRUMENTS = pairs(`Harorat = termometr
Atmosfera bosimi = barometr
Kuch = dinamometr
Tok kuchi = ampermetr
Elektr kuchlanish = voltmetr
Havo namligi = gigrometr
Vaqt = sekundomer
Suyuqlik zichligi = areometr
Avtomobil tezligi = spidometr
Yopiq idishdagi gaz bosimi = manometr
Massa = tarozi`);

export const factQuizzes = () => [
  schoolBoth("Geografiya", 6, "Davlatlar va poytaxtlar", CAPITALS, (c) => `${c} poytaxti qaysi shahar?`, (c) => `${c} qaysi davlatning poytaxti?`, { draw: 20 }),
  school("Geografiya", 6, "Davlat qaysi qit'ada?", CONTINENTS, (c) => `${c} dunyoning qaysi qismida joylashgan?`, { draw: 20 }),
  school("Geografiya", 8, "Davlatlar pul birligi", CURRENCIES, (c) => `${c} pul birligi qaysi?`),
  school("Geografiya", 5, "O'zbekiston shaharlari va viloyatlari", REGIONS, (c) => `${c} qaysi hududda joylashgan?`),
  school("Geografiya", 6, "Geografik rekordlar", GEO_FACTS.map(([c, a]) => [c, a]), (c) => `${c} qaysi?`, { wrongs: (r, a, c) => GEO_FACTS.find(([q]) => q === c).slice(2) }),
  merge(
    { level: "maktab", subject: "Kimyo", grade: 7, title: "Kimyoviy elementlar", description: "Elementlar belgisi va tartib raqami." },
    schoolBoth("Kimyo", 7, "Element belgisi", ELEMENTS.map(([n, s]) => [n, s]), (c) => `${c} elementining kimyoviy belgisi?`, (c) => `${c} belgisi qaysi elementga tegishli?`),
    school("Kimyo", 7, "Element tartib raqami", ELEMENTS.map(([n, , z]) => [n, z]), (c) => `${c} elementining davriy jadvaldagi tartib raqami?`),
  ),
  schoolBoth("Kimyo", 8, "Modda formulasi", FORMULAS, (c) => `${c} formulasi qaysi?`, (c) => `${c} — qaysi modda?`),
  merge(
    { level: "maktab", subject: "Tarix", grade: 8, title: "O'zbekiston tarixi", description: "Voqealar va yillar." },
    school("Tarix", 8, "O'zbekiston tarixi: sanalar", HISTORY_UZ, (c) => `${c}: nechanchi yil?`, { wrongs: nearYears, time: 25 }),
    school("Tarix", 8, "O'zbekiston tarixi: voqealar", flip(HISTORY_UZ), (c) => `${c}-yilda qaysi voqea bo'lgan?`, { time: 25, explain: (year, event) => `${event} — ${year}` }),
  ),
  merge(
    { level: "maktab", subject: "Tarix", grade: 9, title: "Jahon tarixi", description: "Voqealar va yillar." },
    school("Tarix", 9, "Jahon tarixi: sanalar", HISTORY_WORLD, (c) => `${c}: nechanchi yil?`, { wrongs: nearYears, time: 25 }),
    school("Tarix", 9, "Jahon tarixi: voqealar", flip(HISTORY_WORLD), (c) => `${c}-yilda qaysi voqea bo'lgan?`, { time: 25, explain: (year, event) => `${event} — ${year}` }),
  ),
  schoolBoth("Adabiyot", 9, "Asar va muallif", WORKS, (c) => `"${c}" asarining muallifi kim?`, (c) => `${c} qaysi asar muallifi?`, {
    backRows: flip(WORKS).filter(([a], i, all) => all.findIndex(([b]) => b === a) === i),
  }),
  schoolBoth("Adabiyot", 8, "Adabiy atamalar", LIT_TERMS, (c) => `${c} nima?`, (c) => `Bu qaysi atama: ${c.toLowerCase()}?`, { time: 25 }),
  school("Biologiya", 7, "Hayvonlar guruhlari", ANIMALS, (c) => `${c} qaysi guruhga kiradi?`),
  schoolBoth("Biologiya", 8, "Odam organlari vazifasi", ORGANS, (c) => `${c}ning asosiy vazifasi?`, (c) => `Qaysi organ: ${c.toLowerCase()}?`, { time: 25 }),
  merge(
    { level: "maktab", subject: "Biologiya", grade: 9, title: "Hujayra va biologik atamalar", description: "Hujayra tuzilishi va biologik atamalar." },
    schoolBoth("Biologiya", 9, "Hujayra tuzilishi", CELL, (c) => `${c}ning vazifasi yoki ta'rifi?`, (c) => `Hujayraning qaysi qismi: ${lower(c)}?`, { time: 25 }),
    schoolBoth("Biologiya", 10, "Biologik atamalar", BIO_TERMS, (c) => `${c} nima?`, (c) => `Bu qaysi atama: ${lower(c)}?`, { time: 25 }),
  ),
  merge(
    { level: "maktab", subject: "Informatika", grade: 7, title: "Kompyuter qurilmalari va Excel", description: "Qurilmalar vazifasi va Excel funksiyalari." },
    schoolBoth("Informatika", 5, "Kompyuter qurilmalari", DEVICES, (c) => `${c} nima qiladi?`, (c) => `Qaysi qurilma: ${lower(c)}?`),
    schoolBoth("Informatika", 7, "Excel funksiyalari", EXCEL, (c) => `Excel'da ${c} funksiyasi nima qiladi?`, (c) => `Excel'da qaysi funksiya ${lower(c)}?`),
  ),
  merge(
    { level: "maktab", subject: "Fizika", grade: 7, title: "O'lchov birliklari va asboblari", description: "Fizik kattaliklar: birligi va o'lchov asbobi." },
    school("Fizika", 7, "Fizik kattaliklar birliklari", PHYS_UNITS, (c) => `${c} qaysi birlikda o'lchanadi?`),
    school("Fizika", 7, "O'lchov asboblari", INSTRUMENTS, (c) => `${c} qaysi asbob bilan o'lchanadi?`),
  ),
].flat();
