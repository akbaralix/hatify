import { bothWays, merge, pairs, table } from "./core.js";

/** Mavzu | sinf | inglizcha / o'zbekcha / ruscha so'zlar. */
const THEMES = `
Ranglar | 2 | red/qizil/красный, blue/ko'k/синий, green/yashil/зелёный, yellow/sariq/жёлтый, black/qora/чёрный, white/oq/белый, brown/jigarrang/коричневый, pink/pushti/розовый, grey/kulrang/серый, purple/binafsha/фиолетовый
Sonlar | 2 | one/bir/один, two/ikki/два, three/uch/три, four/to'rt/четыре, five/besh/пять, six/olti/шесть, seven/yetti/семь, eight/sakkiz/восемь, nine/to'qqiz/девять, ten/o'n/десять
O'nliklar | 3 | twenty/yigirma/двадцать, thirty/o'ttiz/тридцать, forty/qirq/сорок, fifty/ellik/пятьдесят, sixty/oltmish/шестьдесят, seventy/yetmish/семьдесят, eighty/sakson/восемьдесят, ninety/to'qson/девяносто, hundred/yuz/сто, thousand/ming/тысяча
Oila | 2 | mother/ona/мать, father/ota/отец, brother/aka yoki uka/брат, sister/opa yoki singil/сестра, son/o'g'il/сын, daughter/qiz farzand/дочь, grandfather/buva/дедушка, grandmother/buvi/бабушка, husband/er/муж, wife/xotin/жена
Uy hayvonlari | 2 | cat/mushuk/кошка, dog/it/собака, cow/sigir/корова, horse/ot/лошадь, sheep/qo'y/овца, goat/echki/коза, donkey/eshak/осёл, chicken/tovuq/курица, duck/o'rdak/утка, camel/tuya/верблюд
Yovvoyi hayvonlar | 3 | lion/sher/лев, tiger/yo'lbars/тигр, bear/ayiq/медведь, wolf/bo'ri/волк, fox/tulki/лиса, hare/quyon/заяц, elephant/fil/слон, monkey/maymun/обезьяна, deer/bug'u/олень, hedgehog/tipratikan/ёж
Qushlar va hasharotlar | 4 | eagle/burgut/орёл, sparrow/chumchuq/воробей, swallow/qaldirg'och/ласточка, owl/boyo'g'li/сова, crow/qarg'a/ворона, stork/laylak/аист, bee/asalari/пчела, ant/chumoli/муравей, butterfly/kapalak/бабочка, fly/pashsha/муха
Mevalar | 2 | apple/olma/яблоко, pear/nok/груша, grapes/uzum/виноград, peach/shaftoli/персик, apricot/o'rik/абрикос, cherry/olcha/вишня, plum/olxo'ri/слива, pomegranate/anor/гранат, quince/behi/айва, lemon/limon/лимон
Sabzavotlar va poliz ekinlari | 3 | potato/kartoshka/картофель, carrot/sabzi/морковь, onion/piyoz/лук, garlic/sarimsoq/чеснок, cabbage/karam/капуста, cucumber/bodring/огурец, tomato/pomidor/помидор, pumpkin/qovoq/тыква, watermelon/tarvuz/арбуз, beetroot/lavlagi/свёкла
Oziq-ovqat | 3 | bread/non/хлеб, milk/sut/молоко, meat/go'sht/мясо, egg/tuxum/яйцо, butter/sariyog'/масло, rice/guruch/рис, sugar/shakar/сахар, salt/tuz/соль, honey/asal/мёд, cheese/pishloq/сыр
Tana a'zolari | 3 | head/bosh/голова, eye/ko'z/глаз, ear/quloq/ухо, nose/burun/нос, mouth/og'iz/рот, tooth/tish/зуб, neck/bo'yin/шея, knee/tizza/колено, finger/qo'l barmog'i/палец, hair/soch/волосы
Kiyimlar | 3 | shirt/ko'ylak/рубашка, trousers/shim/брюки, skirt/yubka/юбка, coat/palto/пальто, hat/shlyapa/шляпа, shoes/tufli/туфли, socks/paypoq/носки, gloves/qo'lqop/перчатки, scarf/sharf/шарф, belt/kamar/ремень
Uy va mebel | 3 | table/stol/стол, chair/stul/стул, bed/karavot/кровать, window/deraza/окно, door/eshik/дверь, wall/devor/стена, roof/tom/крыша, carpet/gilam/ковёр, mirror/ko'zgu/зеркало, wardrobe/shkaf/шкаф
Oshxona | 4 | spoon/qoshiq/ложка, fork/sanchqi/вилка, knife/pichoq/нож, plate/likopcha/тарелка, cup/piyola/чашка, kettle/choynak/чайник, pot/qozon/кастрюля, fridge/muzlatkich/холодильник, bowl/kosa/миска, napkin/salfetka/салфетка
Maktab | 2 | book/kitob/книга, pen/ruchka/ручка, pencil/qalam/карандаш, notebook/daftar/тетрадь, ruler/chizg'ich/линейка, eraser/o'chirg'ich/ластик, teacher/o'qituvchi/учитель, lesson/dars/урок, blackboard/doska/доска, mark/baho/оценка
Kasblar | 4 | doctor/shifokor/врач, builder/quruvchi/строитель, driver/haydovchi/водитель, cook/oshpaz/повар, farmer/dehqon/фермер, tailor/tikuvchi/портной, judge/sudya/судья, engineer/muhandis/инженер, nurse/hamshira/медсестра, baker/novvoy/пекарь
Hafta kunlari va vaqt | 3 | Monday/dushanba/понедельник, Tuesday/seshanba/вторник, Wednesday/chorshanba/среда, Thursday/payshanba/четверг, Friday/juma/пятница, Saturday/shanba/суббота, Sunday/yakshanba/воскресенье, today/bugun/сегодня, tomorrow/ertaga/завтра, yesterday/kecha/вчера
Oylar | 3 | January/yanvar/январь, February/fevral/февраль, March/mart/март, April/aprel/апрель, June/iyun/июнь, July/iyul/июль, August/avgust/август, September/sentabr/сентябрь, October/oktabr/октябрь, December/dekabr/декабрь
Ob-havo va fasllar | 4 | spring/bahor/весна, summer/yoz/лето, autumn/kuz/осень, winter/qish/зима, rain/yomg'ir/дождь, snow/qor/снег, wind/shamol/ветер, cloud/bulut/облако, thunder/momaqaldiroq/гром, fog/tuman/туман
Tabiat | 4 | mountain/tog'/гора, river/daryo/река, lake/ko'l/озеро, sea/dengiz/море, forest/o'rmon/лес, desert/cho'l/пустыня, island/orol/остров, field/dala/поле, stone/tosh/камень, sand/qum/песок
Osmon va koinot | 5 | sun/quyosh/солнце, moon/oy/луна, star/yulduz/звезда, sky/osmon/небо, earth/yer/земля, planet/sayyora/планета, light/yorug'lik/свет, darkness/zulmat/темнота, air/havo/воздух, fire/olov/огонь
Shahar | 4 | street/ko'cha/улица, bridge/ko'prik/мост, square/maydon/площадь, market/bozor/рынок, hospital/kasalxona/больница, library/kutubxona/библиотека, station/bekat/станция, shop/do'kon/магазин, church/cherkov/церковь, factory/zavod/завод
Transport | 4 | plane/samolyot/самолёт, train/poyezd/поезд, ship/kema/корабль, bicycle/velosiped/велосипед, boat/qayiq/лодка, lorry/yuk mashinasi/грузовик, road/yo'l/дорога, wheel/g'ildirak/колесо, ticket/chipta/билет, passenger/yo'lovchi/пассажир
Kundalik fe'llar | 4 | eat/yemoq/есть, drink/ichmoq/пить, sleep/uxlamoq/спать, read/o'qimoq/читать, write/yozmoq/писать, run/yugurmoq/бежать, speak/gapirmoq/говорить, listen/tinglamoq/слушать, wash/yuvmoq/мыть, work/ishlamoq/работать
Harakat fe'llari | 5 | open/ochmoq/открывать, close/yopmoq/закрывать, buy/sotib olmoq/покупать, sell/sotmoq/продавать, give/bermoq/давать, take/olmoq/брать, build/qurmoq/строить, break/sindirmoq/ломать, find/topmoq/находить, lose/yo'qotmoq/терять
Fikr va his fe'llari | 6 | think/o'ylamoq/думать, know/bilmoq/знать, remember/eslamoq/помнить, forget/unutmoq/забывать, love/sevmoq/любить, hate/nafratlanmoq/ненавидеть, believe/ishonmoq/верить, hope/umid qilmoq/надеяться, laugh/kulmoq/смеяться, cry/yig'lamoq/плакать
Belgi va sifatlar | 4 | big/katta/большой, small/kichik/маленький, long/uzun/длинный, short/qisqa/короткий, new/yangi/новый, old/eski/старый, hot/issiq/горячий, cold/sovuq/холодный, fast/tez/быстрый, slow/sekin/медленный
Qarama-qarshi sifatlar | 5 | clean/toza/чистый, dirty/iflos/грязный, heavy/og'ir/тяжёлый, light/yengil/лёгкий, rich/boy/богатый, poor/kambag'al/бедный, strong/kuchli/сильный, weak/kuchsiz/слабый, deep/chuqur/глубокий, shallow/sayoz/мелкий
Odam xarakteri | 7 | brave/jasur/смелый, lazy/dangasa/ленивый, kind/mehribon/добрый, honest/halol/честный, polite/xushmuomala/вежливый, rude/qo'pol/грубый, clever/aqlli/умный, greedy/ochko'z/жадный, modest/kamtar/скромный, hard-working/mehnatkash/трудолюбивый
His-tuyg'ular | 7 | happy/baxtli/счастливый, sad/g'amgin/грустный, angry/jahldor/злой, tired/charchagan/уставший, hungry/och/голодный, afraid/qo'rqqan/испуганный, surprised/hayron qolgan/удивлённый, calm/xotirjam/спокойный, lonely/yolg'iz/одинокий, proud/mag'rur/гордый
Sport | 6 | game/o'yin/игра, team/jamoa/команда, coach/murabbiy/тренер, victory/g'alaba/победа, defeat/mag'lubiyat/поражение, ball/to'p/мяч, wrestling/kurash/борьба, swimming/suzish/плавание, chess/shaxmat/шахматы, champion/chempion/чемпион
Salomatlik | 7 | health/salomatlik/здоровье, illness/kasallik/болезнь, medicine/dori/лекарство, pain/og'riq/боль, cough/yo'tal/кашель, blood/qon/кровь, heart/yurak/сердце, wound/yara/рана, fever/isitma/жар, treatment/davolash/лечение
Sayohat | 7 | journey/sayohat/путешествие, map/xarita/карта, luggage/yuk/багаж, border/chegara/граница, customs/bojxona/таможня, abroad/chet elda/за границей, guest/mehmon/гость, hotel/mehmonxona/гостиница, tent/chodir/палатка, guide/yo'lboshlovchi/экскурсовод
Tabiiy hodisalar | 8 | earthquake/zilzila/землетрясение, flood/suv toshqini/наводнение, drought/qurg'oqchilik/засуха, storm/bo'ron/буря, lightning/chaqmoq/молния, eclipse/tutilish/затмение, avalanche/ko'chki/лавина, rainbow/kamalak/радуга, hail/do'l/град, frost/ayoz/мороз
Jamiyat | 8 | freedom/erkinlik/свобода, law/qonun/закон, state/davlat/государство, peace/tinchlik/мир, war/urush/война, citizen/fuqaro/гражданин, election/saylov/выборы, right/huquq/право, duty/burch/долг, society/jamiyat/общество
Pul va savdo | 8 | money/pul/деньги, price/narx/цена, tax/soliq/налог, salary/maosh/зарплата, debt/qarz/задолженность, profit/foyda/прибыль, loss/zarar/убыток, goods/tovar/товар, customer/xaridor/покупатель, discount/chegirma/скидка
Ta'lim va fan | 8 | science/fan/наука, knowledge/bilim/знание, research/tadqiqot/исследование, experience/tajriba/опыт, question/savol/вопрос, answer/javob/ответ, language/til/язык, dictionary/lug'at/словарь, mistake/xato/ошибка, success/muvaffaqiyat/успех
Bog' va gullar | 5 | flower/gul/цветок, tree/daraxt/дерево, leaf/barg/лист, root/ildiz/корень, branch/shox/ветка, seed/urug'/семя, grass/o't/трава, rose/atirgul/роза, tulip/lola/тюльпан, garden/bog'/сад
Joylashuv va yo'nalish | 6 | north/shimol/север, south/janub/юг, east/sharq/восток, west/g'arb/запад, left/chap/левый, centre/markaz/центр, corner/burchak/угол, near/yaqin/близко, far/uzoq/далеко, inside/ichkarida/внутри
San'at va dam olish | 6 | music/musiqa/музыка, song/qo'shiq/песня, dance/raqs/танец, painter/rassom/художник, theatre/teatr/театр, museum/muzey/музей, tale/ertak/сказка, poem/she'r/стихотворение, holiday/bayram/праздник, gift/sovg'a/подарок
Uy ishlari va asboblar | 6 | hammer/bolg'a/молоток, saw/arra/пила, nail/mix/гвоздь, needle/igna/игла, thread/ip/нитка, scissors/qaychi/ножницы, broom/supurgi/метла, bucket/chelak/ведро, soap/sovun/мыло, towel/sochiq/полотенце
Matbuot va aloqa | 8 | newspaper/gazeta/газета, magazine/jurnal/журнал, news/yangilik/новость, letter/xat/письмо, envelope/konvert/конверт, address/manzil/адрес, message/xabar/сообщение, advertisement/reklama/реклама, interview/suhbat/интервью, translator/tarjimon/переводчик
Mavhum otlar | 9 | dream/orzu/мечта, truth/haqiqat/правда, lie/yolg'on/ложь, friendship/do'stlik/дружба, courage/jasorat/мужество, patience/sabr/терпение, memory/xotira/память, justice/adolat/справедливость, wisdom/donolik/мудрость, beauty/go'zallik/красота
Texnologiya | 9 | screen/ekran/экран, keyboard/klaviatura/клавиатура, mouse/sichqoncha/мышь, file/fayl/файл, password/parol/пароль, network/tarmoq/сеть, device/qurilma/устройство, link/havola/ссылка, search/qidiruv/поиск, folder/jild/папка
Ekologiya | 9 | environment/atrof-muhit/окружающая среда, pollution/ifloslanish/загрязнение, waste/chiqindi/отходы, climate/iqlim/климат, energy/energiya/энергия, soil/tuproq/почва, species/tur/вид, protection/himoya/охрана, resources/resurslar/ресурсы, extinction/qirilib ketish/вымирание
`;

const themes = new Map(THEMES.trim().split("\n").map((line) => {
  const [title, , words] = line.split(" | ");
  return [title, words.split(", ").map((w) => w.split("/"))];
}));

/** Viktorina nomi | sinf | unga kiradigan mavzular. Xato variantlar so'zning o'z mavzusidan olinadi. */
const WORD_QUIZZES = `
Ranglar va sonlar | 2 | Ranglar, Sonlar, O'nliklar
Oila, maktab va kasblar | 2 | Oila, Maktab, Kasblar
Hayvonlar va qushlar | 2 | Uy hayvonlari, Yovvoyi hayvonlar, Qushlar va hasharotlar
Mevalar, sabzavotlar va oziq-ovqat | 3 | Mevalar, Sabzavotlar va poliz ekinlari, Oziq-ovqat
Tana a'zolari va kiyimlar | 3 | Tana a'zolari, Kiyimlar
Hafta kunlari, oylar va ob-havo | 3 | Hafta kunlari va vaqt, Oylar, Ob-havo va fasllar
Uy, oshxona va asboblar | 4 | Uy va mebel, Oshxona, Uy ishlari va asboblar
Shahar va transport | 4 | Shahar, Transport
Tabiat, koinot va gullar | 5 | Tabiat, Osmon va koinot, Bog' va gullar
Fe'llar | 5 | Kundalik fe'llar, Harakat fe'llari, Fikr va his fe'llari
Sifatlar | 5 | Belgi va sifatlar, Qarama-qarshi sifatlar
Sport, san'at va salomatlik | 6 | Sport, San'at va dam olish, Salomatlik
Sayohat va yo'nalishlar | 7 | Sayohat, Joylashuv va yo'nalish
Odam xarakteri va his-tuyg'ular | 7 | Odam xarakteri, His-tuyg'ular
Jamiyat, pul va mavhum otlar | 8 | Jamiyat, Pul va savdo, Mavhum otlar
Ta'lim, matbuot va texnologiya | 8 | Ta'lim va fan, Matbuot va aloqa, Texnologiya
Tabiiy hodisalar va ekologiya | 9 | Tabiiy hodisalar, Ekologiya
`.trim().split("\n").map((line) => {
  const [title, grade, parts] = line.split(" | ");
  return { title, grade: Number(grade), parts: parts.split(", ") };
});

/** Bitta til bo'yicha so'z viktorinasi: `column` — THEMES'dagi til ustuni, `adverb` — "inglizcha" kabi. */
const wordQuiz = ({ title, grade, parts }, subject, column, adverb) => {
  const info = { level: "maktab", subject, grade };
  return merge(
    { ...info, title, description: `So'zlar tarjimasi, ikki tomonga: ${parts.join(", ").toLowerCase()}.` },
    ...parts.map((name) => bothWays({
      ...info,
      title: name,
      rows: themes.get(name).map((word) => [word[column], word[1]]),
      ask: (w) => `"${w}" so'zining tarjimasi?`,
      askBack: (w) => `"${w}" ${adverb} qanday bo'ladi?`,
    })),
  );
};

const VERBS = `be was been bo'lmoq
become became become (biror narsaga) aylanmoq
begin began begun boshlamoq
bite bit bitten tishlamoq
blow blew blown puflamoq
break broke broken sindirmoq
bring brought brought olib kelmoq
build built built qurmoq
buy bought bought sotib olmoq
catch caught caught tutib olmoq
choose chose chosen tanlamoq
come came come kelmoq
do did done bajarmoq
draw drew drawn rasm chizmoq
drink drank drunk ichmoq
drive drove driven mashina haydamoq
eat ate eaten yemoq
fall fell fallen yiqilmoq
feed fed fed ovqatlantirmoq
feel felt felt his qilmoq
fight fought fought jang qilmoq
find found found topmoq
fly flew flown uchmoq
forget forgot forgotten unutmoq
forgive forgave forgiven kechirmoq
freeze froze frozen muzlamoq
give gave given bermoq
go went gone bormoq
grow grew grown o'smoq
hear heard heard eshitmoq
hide hid hidden yashirmoq
hold held held ushlab turmoq
keep kept kept saqlamoq
know knew known bilmoq
leave left left tark etmoq
lend lent lent qarz bermoq
lose lost lost yo'qotmoq
make made made yasamoq
mean meant meant anglatmoq
meet met met uchrashmoq
pay paid paid to'lamoq
ride rode ridden minmoq
ring rang rung jiringlamoq
rise rose risen ko'tarilmoq
run ran run yugurmoq
say said said demoq
see saw seen ko'rmoq
sell sold sold sotmoq
send sent sent yubormoq
shake shook shaken silkitmoq
sing sang sung kuylamoq
sit sat sat o'tirmoq
sleep slept slept uxlamoq
speak spoke spoken gapirmoq
spend spent spent sarflamoq
stand stood stood tik turmoq
steal stole stolen o'g'irlamoq
swim swam swum suzmoq
take took taken olmoq
teach taught taught o'qitmoq
tear tore torn yirtmoq
tell told told aytib bermoq
think thought thought o'ylamoq
throw threw thrown otmoq
understand understood understood tushunmoq
wake woke woken uyg'onmoq
wear wore worn kiymoq
win won won yutmoq
write wrote written yozmoq`.split("\n").map((l) => { const [v1, v2, v3, ...uz] = l.split(" "); return { v1, v2, v3, uz: uz.join(" ") }; });

/** Noto'g'ri fe'l shakliga odatiy xatolar: -ed, boshqa shakl, o'zgarmagan shakl. */
const explainVerb = (v) => {
  const x = VERBS.find((y) => y.v1 === v);
  return `${x.v1} — ${x.v2} — ${x.v3} (${x.uz})`;
};
const verbTable = (title, form, other) => {
  const byAnswer = new Map(VERBS.map((v) => [v[form], v]));
  return table({
    level: "maktab", subject: "Ingliz tili", grade: 7, title, description: "Noto'g'ri fe'llar shakllari.",
    rows: VERBS.map((v) => [v.v1, v[form]]),
    ask: (v) => `"${v}" fe'lining ${form === "v2" ? "o'tgan zamon (V2)" : "sifatdosh (V3)"} shakli?`,
    wrongs: (r, a) => { const v = byAnswer.get(a); const ed = v.v1.endsWith("e") ? `${v.v1}d` : `${v.v1}ed`; return [...new Set([ed, v[other], v.v1, `${v.v2}ed`, `${v.v1}en`, `${v.v1}t`])].filter((w) => w !== a && w !== v[form]); },
    explain: explainVerb,
  });
};

const en = (rest) => ({ level: "maktab", subject: "Ingliz tili", ...rest });
const ona = (rest) => ({ level: "maktab", subject: "Ona tili", ...rest });

const PLURALS = pairs(`child = children
man = men
woman = women
foot = feet
tooth = teeth
mouse = mice
goose = geese
person = people
knife = knives
wife = wives
leaf = leaves
wolf = wolves
city = cities
baby = babies
country = countries
box = boxes
bus = buses
watch = watches
dish = dishes
potato = potatoes
tomato = tomatoes
boy = boys
key = keys
photo = photos`);
const DEGREES = pairs(`good = better
bad = worse
far = farther
little = less
many = more
big = bigger
hot = hotter
thin = thinner
happy = happier
easy = easier
busy = busier
large = larger
nice = nicer
young = younger
beautiful = more beautiful
expensive = more expensive
interesting = more interesting
difficult = more difficult
comfortable = more comfortable
careful = more careful`);
const SYN = pairs(`chiroyli = go'zal
katta = ulkan
yuz = chehra
yurak = qalb
odam = inson
vatan = yurt
do'st = o'rtoq
baxt = saodat
aqlli = dono
kuch = quvvat
osmon = samo
sovg'a = hadya
jang = urush
xursand = shod
tez = ildam
botir = jasur
kambag'al = qashshoq
dunyo = olam
hid = is
yolg'iz = tanho
xat = maktub
musofir = g'arib
suhbat = gurung
mashhur = dongdor
halol = pok
g'am = qayg'u
ovoz = sado
maqsad = niyat`);
const ANT = pairs(`baland = past
keng = tor
uzoq = yaqin
qattiq = yumshoq
achchiq = shirin
do'st = dushman
kun = tun
yosh = qari
kirish = chiqish
kulmoq = yig'lamoq
boshlanish = tugash
foyda = zarar
erta = kech
uzun = qisqa
to'la = bo'sh
qalin = yupqa
ho'l = quruq
saxiy = baxil
urush = tinchlik
yaxshi = yomon
issiq = sovuq
yengil = og'ir
katta = kichik
oq = qora
boy = kambag'al
yangi = eski
rost = yolg'on
bor = yo'q
savol = javob
tirik = o'lik
kuchli = zaif`);
const PROVERBS = pairs(`Bilagi zo'r birni yengar, = bilimi zo'r mingni yengar
Yetti o'lchab = bir kes
Do'st achitib gapirar, = dushman kuldirib
Hunari yo'q kishining = mazasi yo'q ishining
Nima eksang, = shuni o'rasan
Birlashgan o'zar, = birlashmagan to'zar
Mehnat qilib topganing = qandu asal totganing
Olim bo'lsang, = olam seniki
Bugungi ishni = ertaga qo'yma
Tomchi tomaverib = tosh yorar
Bir kattaning gapiga kir, = bir kichikning
Yaxshi topib gapirar, = yomon qopib gapirar
Qimirlagan = qir oshar
Kuch — = birlikda
Oz-oz o'rganib dono bo'lur, = qatra-qatra yig'ilib daryo bo'lur
Ko'rpangga qarab = oyoq uzat
Sabrning tagi = sariq oltin
Vaqting ketdi — = naqding ketdi
Yer haydasang kuz hayda, = kuz haydamasang yuz hayda
Daryo suvini bahor toshirar, = odam qadrini mehnat oshirar`);
const POS = pairs(`kitob = ot
daraxt = ot
maktab = ot
do'stlik = ot
shahar = ot
bilim = ot
yozuvchi = ot
yugurmoq = fe'l
o'qidi = fe'l
keladi = fe'l
yozgan edi = fe'l
kuldi = fe'l
ishlamoq = fe'l
boring = fe'l
qizil = sifat
shirin = sifat
aqlli = sifat
keng = sifat
chiroyli = sifat
mehribon = sifat
baland = sifat
besh = son
yigirma = son
o'ninchi = son
yuzta = son
uchala = son
men = olmosh
ular = olmosh
kim = olmosh
o'zi = olmosh
hamma = olmosh
qaysi = olmosh
tez-tez = ravish
kecha (keldi) = ravish
hozir = ravish
asta-sekin = ravish
doim = ravish
bugun = ravish
va = bog'lovchi
lekin = bog'lovchi`);

export const languageQuizzes = () => [
  ...WORD_QUIZZES.flatMap((quiz) => [
    ...wordQuiz(quiz, "Ingliz tili", 0, "inglizcha"),
    ...wordQuiz(quiz, "Rus tili", 2, "ruscha"),
  ]),
  merge(
    { level: "maktab", subject: "Ingliz tili", grade: 7, title: "Noto'g'ri fe'llar", description: "Noto'g'ri fe'llar: V2, V3 shakllari va ma'nosi." },
    verbTable("Noto'g'ri fe'llar: V2", "v2", "v3"),
    verbTable("Noto'g'ri fe'llar: V3", "v3", "v2"),
    table(en({ grade: 7, title: "Noto'g'ri fe'llar: ma'nosi", rows: VERBS.map((v) => [v.v1, v.uz]), ask: (v) => `"to ${v}" fe'lining ma'nosi?`, explain: explainVerb })),
  ),
  merge(
    { level: "maktab", subject: "Ingliz tili", grade: 6, title: "Ko'plik va sifat darajalari", description: "Otlarning ko'pligi va sifatning qiyosiy darajasi." },
    table(en({ grade: 5, title: "Otlarning ko'pligi", description: "Birlikdan ko'plikka.", rows: PLURALS, ask: (w) => `"${w}" so'zining ko'plik shakli?`, wrongs: (r, a) => { const s = PLURALS.find(([, p]) => p === a)[0]; return [`${s}s`, `${s}es`, s, `${s}ies`, `${s}en`]; } })),
    table(en({ grade: 6, title: "Sifatning qiyosiy darajasi", description: "Comparative degree.", rows: DEGREES, ask: (w) => `"${w}" sifatining qiyosiy darajasi?`, wrongs: (r, a) => { const s = DEGREES.find(([, p]) => p === a)[0]; return [`more ${s}`, `${s}er`, `most ${s}`, `${s}est`, `more ${s}er`]; } })),
  ),
  table(ona({ grade: 5, title: "Sinonimlar", description: "Ma'nodosh so'zlar.", rows: SYN, ask: (w) => `"${w}" so'zining sinonimi?` })),
  table(ona({ grade: 5, title: "Antonimlar", description: "Zid ma'noli so'zlar.", rows: ANT, ask: (w) => `"${w}" so'zining antonimi?` })),
  bothWays(ona({ grade: 6, title: "Maqolni davom ettiring", description: "O'zbek xalq maqollari.", rows: PROVERBS, ask: (w) => `Maqolni davom ettiring: "${w} ..."`, askBack: (w) => `Maqolning boshini toping: "... ${w}"`, explain: (a, b) => `${a} ${b}` })),
  table(ona({ grade: 7, title: "So'z turkumlari", description: "So'zning qaysi turkumga kirishini aniqlang.", rows: POS, ask: (w) => `"${w}" so'zi qaysi turkumga kiradi?` })),
].flat();
