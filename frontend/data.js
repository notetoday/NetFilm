/* 数据层（唯一数据源入口）
 *
 * 字段约定与后端接口契约保持一致，联调时只需把 config.useMock 改为 false：
 *   MediaItem: { id, media_type(movie|tv), title, poster_path, backdrop_path,
 *                year, release_date, vote_average, genre_ids, overview,
 *                trailer:{kind:"youtube",url,key,site:"YouTube",type,official,name,published_at,thumbnail}
 *                  | {kind:"file"|"vimeo",url,key,site,...} | null,
 *                trailerCandidates:[同 trailer 结构]（Hero 候选合并列表：trailer 本身第一、
 *                  其余按 official 优先，name 含 Fan Edit 降权；兼容后端 trailers/candidates/
 *                  trailer_candidates 字段名，字段最终名以 data.js 映射为准）
 *                trailers:[...]（详情仅归一化后端真实数组，最多 3 项；无数据为空数组） }
 *                后端 YouTube trailer:{key,site,type,official,name,published_at,embed_url,thumbnail}；
 *                兼容 trailer_url / preview_url / preview_video_url / videos[] / video 对象。
 *   Detail:    MediaItem + { genres:[{id,name}], runtime, seasons, status,
 *                original_language, certification, created_by,
 *                credits:{cast:[{id,name,character,profile_path}]},
 *                similar:{results:[MediaItem]}, belongs_to_collection:{id,name}|null,
 *                images:{backdrops:[{file_path}]}, budget?, box_office? }
 *   Home（后端原始）: { hero: MediaItem | MediaItem[], providers:[{id,name,logo_path}],
 *                top10:[], collections:[{id,name,...}], rails:[{id,title,items}] }
 *   Collection（后端原始）: { id, name, overview, poster_path, backdrop_path, parts:[MediaItem] }
 *   ListResult:{ page, total_pages, total_results, results:[MediaItem] }
 *   Playback:  { playable, reason?, sources:[{provider_id,provider_name,type,url}] }
 *   Health:    { status, tmdb_configured, playback_configured }
 *   Error:     { error:{ code, message } }
 *              code ∈ invalid_params | not_found | tmdb_not_configured |
 *                      tmdb_upstream_error | rate_limited
 *
 * 防御性归一化：hero 可为对象/数组/null，collections 可为 name/title，similar 可为数组/{results}，
 * collection 可为 parts/items，图片字段可为空或 TMDB 相对路径（/abc.jpg）。归一化后统一供页面消费。
 * TMDB 相对图片路径由数据层拼 image.tmdb.org 公开图片地址（不带任何 Key）；mock 使用本地演示图片。
 * 播放只消费后端 /api/playback 返回的已授权 sources；无授权时 playable=false，前端显示不可播状态。
 */
(function () {
  "use strict";
  var CFG = window.JTGFLIX_CONFIG || { apiBase: "", useMock: true, language: "zh-CN", region: "US" };
  function curLang() {
    try {
      var v = localStorage.getItem("jtgflix-lang");
      if (v) { try { v = JSON.parse(v); } catch (e) {} if (v === "en" || v === "en-US") return "en-US"; if (v === "zh-CN" || v === "zh") return "zh-CN"; }
    } catch (e) {}
    return (CFG.language === "en-US" || CFG.language === "en") ? "en-US" : "zh-CN";
  }

  /* ================= Mock 数据集（字段与契约一致，仅本地预览） ================= */
  var GENRES = {
    28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
    99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History",
    27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Science Fiction",
    53: "Thriller", 10752: "War", 37: "Western",
    10759: "Action & Adventure", 10762: "Kids", 10763: "News", 10764: "Reality",
    10765: "Sci-Fi & Fantasy", 10767: "Soap", 10768: "War & Politics"
  };

  var GENRES_ZH = {28:"动作",12:"冒险",16:"动画",35:"喜剧",80:"犯罪",99:"纪录片",18:"剧情",10751:"家庭",14:"奇幻",36:"历史",27:"恐怖",10402:"音乐",9648:"悬疑",10749:"爱情",878:"科幻",53:"惊悚",10752:"战争",37:"西部",10759:"动作冒险",10762:"儿童",10763:"新闻",10764:"真人秀",10765:"科幻奇幻",10767:"肥皂剧",10768:"战争与政治",10770:"电视电影"};
  function genreNameOf(id) { return curLang() === "zh-CN" && GENRES_ZH[id] ? GENRES_ZH[id] : (GENRES[id] || ("Genre " + id)); }
  var PROVIDERS = [
    { id: 8, name: "Netflix" }, { id: 9, name: "Prime Video" }, { id: 337, name: "Disney+" },
    { id: 15, name: "Hulu" }, { id: 1899, name: "Max" }, { id: 384, name: "Apple TV+" },
    { id: 350, name: "Paramount+" }, { id: 386, name: "Peacock" }, { id: 531, name: "Crunchyroll" },
    { id: 408, name: "Starz" }, { id: 417, name: "AMC+" }
  ];

  function mi(id, type, title, poster, backdrop, year, vote, genres, overview, extra) {
    var o = {
      id: id, media_type: type, title: title, poster_path: poster, backdrop_path: backdrop,
      year: year, release_date: year + "-01-01", vote_average: vote,
      genre_ids: genres, overview: overview,
      _providers: [], _origin: "US", _popularity: 50, _lang: "en"
    };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }

  var ITEMS = [
    mi(693134, "movie", "Dune: Part Two", "assets/desert.jpg", null, 2024, 8.2, [878, 12],
      "Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family. Facing a choice between the love of his life and the fate of the known universe, he endeavors to prevent a terrible future only he can foresee.",
      { _providers: [8, 9, 1899], _popularity: 98 }),
    mi(872585, "movie", "Oppenheimer", "assets/desert.jpg", "assets/desert.jpg", 2023, 8.1, [18, 36, 53],
      "The story of J. Robert Oppenheimer and his pivotal role in the development of the atomic bomb during World War II — and the devastating moral weight that followed.",
      { _providers: [9, 15], _popularity: 95 }),
    mi(278, "movie", "The Shawshank Redemption", "assets/desert.jpg", "assets/desert.jpg", 1994, 8.7, [18, 80],
      "Imprisoned for a crime he did not commit, banker Andy Dufresne forms an unlikely friendship and discovers hope and redemption through small acts of courage over decades behind bars.",
      { _providers: [1899, 350], _popularity: 88 }),
    mi(155, "movie", "The Dark Knight", "assets/desert.jpg", null, 2008, 8.5, [18, 28, 80],
      "Batman raises the stakes in his war on crime, but the Joker — a criminal mastermind with a twisted sense of humor — plunges Gotham into anarchy and forces the Dark Knight ever closer to crossing the line between hero and vigilante.",
      { _providers: [1899, 8], _popularity: 93 }),
    mi(157336, "movie", "Interstellar", "assets/desert.jpg", "assets/desert.jpg", 2014, 8.4, [12, 18, 878],
      "With Earth becoming uninhabitable, a team of explorers travels through a wormhole in space in an attempt to ensure humanity's survival — a journey that tests the limits of love, time, and sacrifice.",
      { _providers: [350, 9], _popularity: 91 }),
    mi(27205, "movie", "Inception", "assets/desert.jpg", "assets/desert.jpg", 2010, 8.4, [28, 878, 12],
      "A skilled thief who steals secrets from deep within the subconscious is offered one last job: plant an idea inside a target's mind. If he succeeds, it will be the perfect crime.",
      { _providers: [8, 1899], _popularity: 90 }),
    mi(299534, "movie", "Avengers: Endgame", "assets/desert.jpg", null, 2019, 8.2, [12, 28, 878],
      "After the devastating events of Infinity War, the universe is in ruins. With the help of remaining allies, the Avengers assemble once more to reverse Thanos' actions and restore balance.",
      { _providers: [337, 8], _popularity: 94, _collection: { id: 20, name: "Marvel Cinematic Universe" } }),
    mi(299536, "movie", "Avengers: Infinity War", "assets/desert.jpg", null, 2018, 8.2, [12, 28, 878],
      "The Avengers and their allies must be willing to sacrifice all in an attempt to defeat the powerful Thanos before his blitz of devastation puts an end to the universe.",
      { _providers: [337, 8], _popularity: 92, _collection: { id: 20, name: "Marvel Cinematic Universe" } }),
    mi(603692, "movie", "John Wick: Chapter 4", "assets/desert.jpg", "assets/desert.jpg", 2023, 7.7, [28, 53, 80],
      "With the price on his head ever increasing, legendary hit man John Wick uncovers a path to defeating the High Table. But before he can earn his freedom, Wick must face a new enemy across the globe.",
      { _providers: [8, 9], _popularity: 89, _collection: { id: 30, name: "John Wick Collection" } }),
    mi(414906, "movie", "The Batman", "assets/desert.jpg", null, 2022, 7.7, [80, 9648, 53],
      "In his second year of fighting crime, Batman uncovers corruption in Gotham City while pursuing the Riddler, a sadistic killer targeting the city's elite.",
      { _providers: [1899, 8], _popularity: 87 }),
    mi(569094, "movie", "Spider-Man: Across the Spider-Verse", "assets/desert.jpg", null, 2023, 8.4, [16, 12, 28],
      "Miles Morales catapults across the Multiverse, where he encounters a society of Spider-People charged with protecting its very existence — and must redefine what it means to be a hero.",
      { _providers: [8, 337], _popularity: 86, _collection: { id: 40, name: "Spider-Verse Collection" } }),
    mi(475557, "movie", "Joker", "assets/desert.jpg", null, 2019, 8.1, [80, 18, 53],
      "A failed comedian, isolated and disregarded by society, begins a slow descent into madness as he transforms into the criminal mastermind known as the Joker.",
      { _providers: [1899, 8], _popularity: 84 }),
    mi(76600, "movie", "Avatar: The Way of Water", "assets/desert.jpg", null, 2022, 7.6, [878, 12, 28],
      "Jake Sully and Neytiri have formed a family on Pandora. When an ancient threat resurfaces, they must fight a difficult war against the humans and protect what matters most.",
      { _providers: [337, 15], _popularity: 83 }),
    mi(361743, "movie", "Top Gun: Maverick", "assets/desert.jpg", null, 2022, 8.2, [28, 18],
      "After more than thirty years of service, Pete 'Maverick' Mitchell must confront the ghosts of his past when he trains a new squad of graduates for an impossible mission.",
      { _providers: [350, 9], _popularity: 85 }),
    mi(505642, "movie", "Black Panther: Wakanda Forever", "assets/desert.jpg", null, 2022, 7.1, [12, 28, 878],
      "The people of Wakanda fight to protect their home from intervening world powers as they mourn the death of King T'Challa and face a new threat from the deep sea.",
      { _providers: [337, 8], _popularity: 80, _collection: { id: 20, name: "Marvel Cinematic Universe" } }),
    mi(502356, "movie", "The Super Mario Bros. Movie", "assets/desert.jpg", null, 2023, 7.7, [16, 12, 10751],
      "Brooklyn plumbers Mario and Luigi are warped to the Mushroom Kingdom and join Princess Peach to stop Bowser's plans for total domination.",
      { _providers: [8, 386], _popularity: 82 }),
    mi(550, "movie", "Fight Club", "assets/desert.jpg", null, 1999, 8.4, [18],
      "An insomniac office worker and a devil-may-care soap maker form an underground fight club that evolves into something far more dangerous.",
      { _providers: [15, 8], _popularity: 81 }),
    mi(13, "movie", "Forrest Gump", "assets/desert.jpg", null, 1994, 8.5, [18, 10749],
      "The presidencies of Kennedy and Johnson, the Vietnam War and other history unfold from the perspective of an Alabama man with an extraordinary life.",
      { _providers: [350, 9], _popularity: 79 }),
    mi(680, "movie", "Pulp Fiction", "assets/desert.jpg", null, 1994, 8.5, [53, 80],
      "The lives of two mob hitmen, a boxer, a gangster's wife and a pair of diner bandits intertwine in four tales of violence and redemption.",
      { _providers: [1899, 15], _popularity: 83 }),
    mi(238, "movie", "The Godfather", "assets/desert.jpg", null, 1972, 8.7, [18, 80],
      "Spanning the years 1945 to 1955, a chronicle of the fictional Italian-American Corleone crime family. When organized crime clan's patriarch is nearly killed, his youngest son steps in.",
      { _providers: [350, 8], _popularity: 82, _collection: { id: 60, name: "The Godfather Collection" } }),
    mi(129, "movie", "Spirited Away", "assets/desert.jpg", null, 2001, 8.5, [16, 10751, 14],
      "A young girl wanders into a world ruled by gods, witches and spirits, where humans are changed into beasts. She must find the courage to free herself and her parents.",
      { _providers: [1899, 8], _popularity: 84, _lang: "ja", _origin: "JP" }),
    mi(496243, "movie", "Parasite", "assets/desert.jpg", null, 2019, 8.5, [53, 18, 35],
      "Greed and class discrimination threaten the newly formed symbiotic relationship between the wealthy Park family and the destitute Kim clan.",
      { _providers: [15, 8], _popularity: 83, _lang: "ko", _origin: "KR" }),
    mi(244786, "movie", "Whiplash", "assets/desert.jpg", null, 2014, 8.4, [18, 10402],
      "A promising young drummer enrolls at a cut-throat music conservatory where his mentor will stop at nothing to realize a student's potential.",
      { _providers: [8, 9], _popularity: 78 }),
    mi(76341, "movie", "Mad Max: Fury Road", "assets/desert.jpg", null, 2015, 7.6, [28, 12, 878],
      "In a post-apocalyptic wasteland, a woman rebels against a tyrannical ruler in search for her homeland with the aid of a group of female prisoners and a drifter named Max.",
      { _providers: [1899, 8], _popularity: 80 }),
    mi(313369, "movie", "La La Land", "assets/desert.jpg", null, 2016, 7.9, [35, 18, 10402, 10749],
      "While navigating their careers in Los Angeles, a pianist and an actress fall in love while attempting to reconcile their aspirations for the future.",
      { _providers: [8, 15], _popularity: 76 }),
    mi(354912, "movie", "Coco", "assets/desert.jpg", null, 2017, 8.2, [16, 10751, 12],
      "Aspiring musician Miguel journeys to the stunning Land of the Dead to find his idol and unlock the real story behind his family's history.",
      { _providers: [337, 8], _popularity: 79 }),
    mi(862, "movie", "Toy Story", "assets/desert.jpg", null, 1995, 8.0, [16, 10751, 35],
      "A cowboy doll is profoundly threatened and jealous when a new spaceman figure supplants him as top toy in a boy's room.",
      { _providers: [337, 8], _popularity: 77, _collection: { id: 50, name: "Toy Story Collection" } }),
    mi(372058, "movie", "Your Name", "assets/desert.jpg", null, 2016, 8.5, [16, 18, 10749],
      "Two teenagers share a profound, magical connection upon discovering they are swapping bodies. But things become even more complicated when they decide to meet in person.",
      { _providers: [531, 8], _popularity: 81, _lang: "ja", _origin: "JP" }),
    mi(438631, "movie", "Dune", "assets/desert.jpg", "assets/desert.jpg", 2021, 7.8, [878, 12],
      "Paul Atreides, a brilliant young man born into a great destiny, must travel to the most dangerous planet in the universe to ensure the future of his family and his people.",
      { _providers: [1899, 8], _popularity: 87, _collection: { id: 10, name: "Dune Collection" } }),
    mi(545611, "movie", "Everything Everywhere All at Once", "assets/desert.jpg", null, 2022, 7.8, [28, 12, 878],
      "An aging Chinese immigrant is swept up in an insane adventure, where she alone can save the world by exploring other universes connecting with the lives she could have led.",
      { _providers: [350, 8], _popularity: 82 }),

    mi(1396, "tv", "Breaking Bad", "assets/desert.jpg", null, 2008, 8.9, [18, 80],
      "A chemistry teacher diagnosed with inoperable lung cancer turns to manufacturing and selling methamphetamine to secure his family's future.",
      { _providers: [8, 9], _popularity: 92 }),
    mi(66732, "tv", "Stranger Things", "assets/desert.jpg", "assets/desert.jpg", 2016, 8.6, [18, 9648, 878],
      "When a young boy vanishes, a small town uncovers a mystery involving secret experiments, terrifying supernatural forces and one strange little girl.",
      { _providers: [8], _popularity: 93 }),
    mi(100088, "tv", "The Last of Us", "assets/desert.jpg", "assets/desert.jpg", 2023, 8.6, [18, 878],
      "Twenty years after modern civilization has been destroyed, Joel is hired to smuggle Ellie out of an oppressive quarantine zone. What starts as a small job soon becomes a brutal, heartbreaking journey.",
      { _providers: [1899, 8], _popularity: 94 }),
    mi(119051, "tv", "Wednesday", "assets/desert.jpg", null, 2022, 8.5, [35, 9648, 10765],
      "Wednesday Addams investigates a monstrous mystery at Nevermore Academy while mastering her emerging psychic ability and navigating new relationships.",
      { _providers: [8], _popularity: 88 }),
    mi(93405, "tv", "Squid Game", "assets/desert.jpg", "assets/desert.jpg", 2021, 7.8, [18, 53, 10759],
      "Hundreds of cash-strapped players accept a strange invitation to compete in children's games for a tempting prize — with deadly high stakes.",
      { _providers: [8], _popularity: 90, _lang: "ko", _origin: "KR" }),
    mi(1399, "tv", "Game of Thrones", "assets/desert.jpg", "assets/desert.jpg", 2011, 8.4, [18, 10765, 10759],
      "Nine noble families wage war for control of the mythical lands of Westeros, while an ancient enemy returns after being dormant for millennia.",
      { _providers: [1899, 8], _popularity: 89 }),
    mi(2316, "tv", "The Office", "assets/desert.jpg", null, 2005, 8.9, [35],
      "A mockumentary on a group of typical office workers, where the workday consists of ego clashes, inappropriate behavior, and tedium.",
      { _providers: [8, 386], _popularity: 81 }),
    mi(1402, "tv", "The Walking Dead", null, null, 2010, 8.1, [18, 10759, 27],
      "Sheriff's deputy Rick Grimes awakens from a coma to find a post-apocalyptic world dominated by flesh-eating zombies, and he sets out to find his family.",
      { _providers: [8, 417], _popularity: 78 }),
    mi(1429, "tv", "Attack on Titan", "assets/mountains.jpg", null, 2013, 8.7, [16, 10765, 10759],
      "Several hundred years ago, humans were nearly exterminated by titans. A small society survives behind three walls, until a colossal titan breaches the outer wall.",
      { _providers: [531, 8], _popularity: 91, _lang: "ja", _origin: "JP" }),
    mi(129874, "tv", "Demon Slayer: Kimetsu no Yaiba", "assets/desert.jpg", null, 2019, 8.6, [16, 10759, 35],
      "After his family is brutally murdered and his sister turned into a demon, Tanjiro Kamado sets out on a journey to avenge his family and cure his sister.",
      { _providers: [531, 8], _popularity: 87, _lang: "ja", _origin: "JP" }),
    mi(222847, "tv", "Jujutsu Kaisen", "assets/mountains.jpg", null, 2020, 8.6, [16, 10759, 35],
      "A boy swallows a cursed talisman — the finger of a demon — and becomes cursed himself. He enters a shaman school to be able to locate the demon's other body parts and thus exorcise himself.",
      { _providers: [531, 8], _popularity: 88, _lang: "ja", _origin: "JP" }),
    mi(37854, "tv", "One Piece", "assets/mountains.jpg", null, 1999, 8.7, [16, 10759, 35],
      "Monkey D. Luffy sails with his crew of Straw Hat pirates through the Grand Line to find the treasure One Piece and become the new King of the Pirates.",
      { _providers: [531, 8], _popularity: 90, _lang: "ja", _origin: "JP" })
  ];

  // Mock artwork consists of locally stored generic landscapes, not actual film posters.
  var DEMO_ART = ["assets/desert.jpg", "assets/city.jpg", "assets/mountains.jpg", "assets/night.jpg", "assets/dunes.jpg", "assets/lights.jpg"];
  ITEMS.forEach(function (it, index) {
    var overrides = { 693134: 1, 872585: 3, 157336: 2, 603692: 5, 100088: 4, 93405: 1, 438631: 0 };
    var pick = overrides[it.id] === undefined ? index % DEMO_ART.length : overrides[it.id];
    it.poster_path = DEMO_ART[pick];
    it.backdrop_path = DEMO_ART[pick];
  });
  var byKey = {};
  ITEMS.forEach(function (it) { byKey[it.media_type + ":" + it.id] = it; });

  var COLLECTIONS = [
    { id: 10, name: "Dune Collection", title: "Dune Collection", overview: "The saga of Paul Atreides and the desert planet Arrakis.", backdrop_path: "assets/desert.jpg", itemKeys: ["movie:438631", "movie:693134"] },
    { id: 20, name: "Marvel Cinematic Universe", title: "Marvel Cinematic Universe", overview: "Earth's mightiest heroes, assembled across the Infinity Saga.", backdrop_path: null, itemKeys: ["movie:299536", "movie:299534", "movie:505642"] },
    { id: 30, name: "John Wick Collection", title: "John Wick Collection", overview: "Every chapter of the legendary hit man's journey.", backdrop_path: "assets/desert.jpg", itemKeys: ["movie:603692"] },
    { id: 40, name: "Spider-Verse Collection", title: "Spider-Verse Collection", overview: "Miles Morales and the many Spider-People of the Multiverse.", backdrop_path: null, itemKeys: ["movie:569094"] },
    { id: 50, name: "Toy Story Collection", title: "Toy Story Collection", overview: "To infinity — and beyond — with Woody, Buzz and friends.", backdrop_path: null, itemKeys: ["movie:862", "movie:502356"] },
    { id: 60, name: "The Godfather Collection", title: "The Godfather Collection", overview: "The definitive crime saga of the Corleone family.", backdrop_path: null, itemKeys: ["movie:238"] }
  ];

  var RUNTIME = { 693134: 166, 872585: 180, 278: 142, 155: 152, 157336: 169, 27205: 148, 299534: 181, 299536: 149, 603692: 169, 414906: 176, 569094: 140, 475557: 122, 76600: 192, 361743: 130, 505642: 161, 502356: 92, 550: 139, 13: 142, 680: 154, 238: 175, 129: 125, 496243: 132, 244786: 106, 76341: 120, 313369: 128, 354912: 105, 862: 81, 372058: 106, 438631: 155, 545611: 139 };
  var SEASONS = { 1396: [5, 7, 13, 13, 16], 66732: [8, 9, 8, 9], 100088: [9, 7], 119051: [8, 8], 93405: [9, 7, 6], 1399: [10, 10, 10, 10, 10, 10, 7, 6], 2316: [22, 22, 25, 19, 24, 28, 24, 24, 25], 1402: [13, 13, 16, 16, 16, 16, 16, 16, 16, 16, 8, 24], 1429: [25, 12, 22, 16], 129874: [26, 18, 11, 8], 222847: [24, 23], 37854: [61, 92, 130] };
  var CERT = { 693134: "PG-13", 872585: "R", 278: "R", 155: "PG-13", 157336: "PG-13", 27205: "PG-13", 299534: "PG-13", 299536: "PG-13", 603692: "R", 414906: "PG-13", 569094: "PG", 475557: "R", 76600: "PG-13", 361743: "PG-13", 505642: "PG-13", 502356: "PG", 550: "R", 13: "PG-13", 680: "R", 238: "R", 129: "PG", 496243: "R", 244786: "R", 76341: "R", 313369: "PG-13", 354912: "PG", 862: "G", 372058: "PG", 438631: "PG-13", 545611: "R", 1396: "TV-MA", 66732: "TV-14", 100088: "TV-MA", 119051: "TV-14", 93405: "TV-MA", 1399: "TV-MA", 2316: "TV-14", 1402: "TV-MA", 1429: "TV-MA", 129874: "TV-MA", 222847: "TV-MA", 37854: "TV-14" };
  var CREATOR = { 693134: "Denis Villeneuve", 438631: "Denis Villeneuve", 872585: "Christopher Nolan", 155: "Christopher Nolan", 27205: "Christopher Nolan", 157336: "Christopher Nolan", 603692: "Chad Stahelski", 569094: "Joaquim Dos Santos", 1396: "Vince Gilligan", 66732: "The Duffer Brothers", 100088: "Craig Mazin, Neil Druckmann", 93405: "Hwang Dong-hyuk", 1399: "David Benioff, D.B. Weiss", 1429: "Hajime Isayama", 129874: "Koyoharu Gotouge", 37854: "Eiichiro Oda", 222847: "Gege Akutami" };

  function castOf(pairs) {
    return pairs.map(function (p, i) { return { id: 9000 + i, name: p[0], character: p[1], profile_path: null }; });
  }
  var CAST = {
    "movie:693134": castOf([["Timothée Chalamet", "Paul Atreides"], ["Zendaya", "Chani"], ["Rebecca Ferguson", "Lady Jessica"], ["Austin Butler", "Feyd-Rautha"], ["Florence Pugh", "Princess Irulan"], ["Javier Bardem", "Stilgar"], ["Josh Brolin", "Gurney Halleck"], ["Christopher Walken", "Emperor Shaddam IV"]]),
    "movie:438631": castOf([["Timothée Chalamet", "Paul Atreides"], ["Rebecca Ferguson", "Lady Jessica"], ["Oscar Isaac", "Leto Atreides"], ["Zendaya", "Chani"], ["Jason Momoa", "Duncan Idaho"]]),
    "movie:872585": castOf([["Cillian Murphy", "J. Robert Oppenheimer"], ["Emily Blunt", "Kitty Oppenheimer"], ["Matt Damon", "Leslie Groves"], ["Robert Downey Jr.", "Lewis Strauss"], ["Florence Pugh", "Jean Tatlock"]]),
    "movie:278": castOf([["Tim Robbins", "Andy Dufresne"], ["Morgan Freeman", "Ellis 'Red' Redding"], ["Bob Gunton", "Warden Norton"]]),
    "movie:155": castOf([["Christian Bale", "Bruce Wayne"], ["Heath Ledger", "Joker"], ["Aaron Eckhart", "Harvey Dent"], ["Michael Caine", "Alfred"], ["Maggie Gyllenhaal", "Rachel Dawes"]]),
    "movie:157336": castOf([["Matthew McConaughey", "Cooper"], ["Anne Hathaway", "Amelia Brand"], ["Jessica Chastain", "Murphy"]]),
    "movie:27205": castOf([["Leonardo DiCaprio", "Cobb"], ["Joseph Gordon-Levitt", "Arthur"], ["Elliot Page", "Ariadne"], ["Tom Hardy", "Eames"]]),
    "movie:603692": castOf([["Keanu Reeves", "John Wick"], ["Donnie Yen", "Caine"], ["Bill Skarsgård", "Marquis"], ["Ian McShane", "Winston"], ["Laurence Fishburne", "Bowery King"]]),
    "movie:299534": castOf([["Robert Downey Jr.", "Tony Stark"], ["Chris Evans", "Steve Rogers"], ["Mark Ruffalo", "Bruce Banner"], ["Chris Hemsworth", "Thor"], ["Scarlett Johansson", "Natasha Romanoff"]]),
    "movie:299536": castOf([["Josh Brolin", "Thanos"], ["Robert Downey Jr.", "Tony Stark"], ["Chris Hemsworth", "Thor"], ["Chadwick Boseman", "T'Challa"]]),
    "movie:414906": castOf([["Robert Pattinson", "Bruce Wayne"], ["Zoë Kravitz", "Selina Kyle"], ["Paul Dano", "The Riddler"], ["Colin Farrell", "The Penguin"]]),
    "movie:569094": castOf([["Shameik Moore", "Miles Morales"], ["Hailee Steinfeld", "Gwen Stacy"], ["Oscar Isaac", "Miguel O'Hara"]]),
    "movie:475557": castOf([["Joaquin Phoenix", "Arthur Fleck"], ["Robert De Niro", "Murray Franklin"]]),
    "tv:1396": castOf([["Bryan Cranston", "Walter White"], ["Aaron Paul", "Jesse Pinkman"], ["Anna Gunn", "Skyler White"], ["Bob Odenkirk", "Saul Goodman"]]),
    "tv:66732": castOf([["Millie Bobby Brown", "Eleven"], ["Finn Wolfhard", "Mike Wheeler"], ["David Harbour", "Jim Hopper"], ["Winona Ryder", "Joyce Byers"]]),
    "tv:100088": castOf([["Pedro Pascal", "Joel Miller"], ["Bella Ramsey", "Ellie Williams"]]),
    "tv:119051": castOf([["Jenna Ortega", "Wednesday Addams"], ["Gwendoline Christie", "Larissa Weems"], ["Emma Myers", "Enid Sinclair"]]),
    "tv:93405": castOf([["Lee Jung-jae", "Seong Gi-hun"], ["Park Hae-soo", "Cho Sang-woo"], ["Jung Ho-yeon", "Kang Sae-byeok"]]),
    "tv:1399": castOf([["Emilia Clarke", "Daenerys Targaryen"], ["Kit Harington", "Jon Snow"], ["Peter Dinklage", "Tyrion Lannister"], ["Lena Headey", "Cersei Lannister"]]),
    "tv:2316": castOf([["Steve Carell", "Michael Scott"], ["Rainn Wilson", "Dwight Schrute"], ["John Krasinski", "Jim Halpert"], ["Jenna Fischer", "Pam Beesly"]]),
    "tv:1429": castOf([["Yuki Kaji", "Eren Yeager"], ["Marina Inoue", "Armin Arlert"], ["Yui Ishikawa", "Mikasa Ackerman"]]),
    "tv:129874": castOf([["Natsuki Hanae", "Tanjiro Kamado"], ["Akari Kito", "Nezuko Kamado"]]),
    "tv:37854": castOf([["Mayumi Tanaka", "Monkey D. Luffy"], ["Kazuya Nakai", "Roronoa Zoro"], ["Akemi Okamura", "Nami"]]),
    "tv:222847": castOf([["Junya Enoki", "Yuji Itadori"], ["Yuma Uchida", "Megumi Fushiguro"], ["Asami Seto", "Nobara Kugisaki"]]),
    "movie:496243": castOf([["Song Kang-ho", "Kim Ki-taek"], ["Lee Sun-kyun", "Park Dong-ik"], ["Cho Yeo-jeong", "Choi Yeon-gyo"]]),
    "movie:129": castOf([["Rumi Hiiragi", "Chihiro Ogino"], ["Miyu Irino", "Haku"], ["Mari Natsuki", "Yubaba"]]),
    "movie:550": castOf([["Brad Pitt", "Tyler Durden"], ["Edward Norton", "The Narrator"], ["Helena Bonham Carter", "Marla Singer"]]),
    "movie:238": castOf([["Marlon Brando", "Vito Corleone"], ["Al Pacino", "Michael Corleone"], ["James Caan", "Sonny Corleone"]]),
    "movie:76341": castOf([["Tom Hardy", "Max Rockatansky"], ["Charlize Theron", "Imperator Furiosa"]]),
    "movie:76600": castOf([["Sam Worthington", "Jake Sully"], ["Zoe Saldaña", "Neytiri"], ["Sigourney Weaver", "Kiri"]]),
    "movie:361743": castOf([["Tom Cruise", "Pete 'Maverick' Mitchell"], ["Miles Teller", "Bradley 'Rooster' Bradshaw"], ["Jennifer Connelly", "Penny Benjamin"]])
  };

  function clean(it) {
    return {
      id: it.id, media_type: it.media_type, title: it.title,
      poster_path: it.poster_path, backdrop_path: it.backdrop_path,
      year: it.year, release_date: it.release_date, vote_average: it.vote_average,
      genre_ids: it.genre_ids.slice(), overview: it.overview,
      trailer: null,
      trailers: []
    };
  }
  function langName(code) {
    var zh = curLang() === "zh-CN";
    var map = zh ? { en: "英语", ja: "日语", ko: "韩语", zh: "中文", fr: "法语", de: "德语", es: "西班牙语", it: "意大利语", ru: "俄语", pt: "葡萄牙语", hi: "印地语", th: "泰语" }
                 : { en: "English", ja: "Japanese", ko: "Korean", zh: "Chinese", fr: "French", de: "German", es: "Spanish", it: "Italian", ru: "Russian", pt: "Portuguese", hi: "Hindi", th: "Thai" };
    return map[code] || code;
  }
  function fmtDate(iso) {
    var d = new Date(iso + "T00:00:00");
    if (isNaN(d)) return iso;
    return d.toLocaleDateString(curLang(), { year: "numeric", month: "long", day: "numeric" });
  }

  /* ================= Mock API 实现（与后端契约同构） ================= */
  function delay(v, ms) { return new Promise(function (res) { setTimeout(function () { res(v); }, ms || 280); }); }
  function paginate(list, page, size) {
    size = size || 20; page = page || 1;
    var total = list.length, pages = Math.max(1, Math.ceil(total / size));
    return { page: page, total_pages: pages, total_results: total, results: list.slice((page - 1) * size, page * size).map(clean) };
  }
  function similarOf(it, n) {
    return ITEMS.filter(function (x) { return x !== it; })
      .map(function (x) { return { x: x, score: x.genre_ids.filter(function (g) { return it.genre_ids.indexOf(g) >= 0; }).length }; })
      .sort(function (a, b) { return b.score - a.score || b.x._popularity - a.x._popularity; })
      .slice(0, n || 10).map(function (s) { return clean(s.x); });
  }

  var MockApi = {
    getHome: function () {
      var byPop = ITEMS.slice().sort(function (a, b) { return b._popularity - a._popularity; });
      var heroIds = ["movie:872585", "movie:157336", "movie:603692", "tv:100088", "tv:93405", "movie:438631"];
      var movies = ITEMS.filter(function (i) { return i.media_type === "movie"; });
      var tvs = ITEMS.filter(function (i) { return i.media_type === "tv"; });
      function pick(ids) { return ids.map(function (k) { return clean(byKey[k]); }).filter(Boolean); }
      function sorted(list, fn) { return list.slice().sort(fn).map(clean); }
      return delay({
        hero: clean(byKey[heroIds[0]]),
        providers: PROVIDERS.map(function (p) { return { id: p.id, name: p.name, logo_path: null }; }),
        top10: byPop.slice(0, 10).map(clean),
        collections: COLLECTIONS.map(function (c) { return { id: c.id, name: c.name, overview: c.overview, poster_path: null, backdrop_path: c.backdrop_path, item_count: c.itemKeys.length }; }),
        rails: [
          { id: "trending", title: "Trending Now", items: byPop.slice(0, 12).map(clean) },
          { id: "top-rated", title: "Top Rated Movies", items: sorted(movies, function (a, b) { return b.vote_average - a.vote_average; }).slice(0, 12) },
          { id: "action", title: "Action & Adventure", items: sorted(ITEMS.filter(function (i) { return i.genre_ids.indexOf(28) >= 0 || i.genre_ids.indexOf(10759) >= 0; }), function (a, b) { return b._popularity - a._popularity; }).slice(0, 12) },
          { id: "animation", title: "Animation Favorites", items: sorted(ITEMS.filter(function (i) { return i.genre_ids.indexOf(16) >= 0; }), function (a, b) { return b.vote_average - a.vote_average; }) },
          { id: "tv", title: "Popular TV Shows", items: sorted(tvs, function (a, b) { return b._popularity - a._popularity; }).slice(0, 12) }
        ]
      });
    },
    getDetail: function (type, id) {
      var it = byKey[type + ":" + id];
      if (!it) return Promise.reject(new ApiError("not_found", "Title not found"));
      var d = clean(it);
      d.genres = it.genre_ids.map(function (g) { return { id: g, name: genreNameOf(g) }; });
      d.status = "Released";
      d.original_language = it._lang;
      d.certification = CERT[it.id] || "";
      d.created_by = CREATOR[it.id] || "";
      if (it.media_type === "movie") {
        d.runtime = RUNTIME[it.id] || 110;
        d.seasons = [];
      } else {
        var eps = SEASONS[it.id] || [8];
        d.runtime = null;
        d.seasons = eps.map(function (n, i) { return { id: 910000 + i, name: "Season " + (i + 1), season_number: i + 1, episode_count: n }; });
      }
      var key = it.media_type + ":" + it.id;
      d.credits = { cast: CAST[key] || [] };
      d.similar = { results: similarOf(it, 10) };
      d.belongs_to_collection = it._collection ? { id: it._collection.id, name: it._collection.name } : null;
      var backs = [];
      if (it.backdrop_path) backs.push({ file_path: it.backdrop_path });
      d.images = { backdrops: backs };
      d.budget = it.id === 693134 ? "$190,000,000" : "";
      d.box_office = it.id === 693134 ? "$714,400,000" : "";
      return delay(d, 320);
    },
    search: function (q, mediaType, page) {
      q = (q || "").trim();
      if (!q) return delay({ page: 1, total_pages: 1, total_results: 0, results: [] });
      var list = ITEMS.filter(function (i) {
        return i.title.toLowerCase().indexOf(q.toLowerCase()) >= 0 &&
          (mediaType === "all" || !mediaType || i.media_type === mediaType);
      }).sort(function (a, b) { return b._popularity - a._popularity; });
      return delay(paginate(list, page, 20));
    },
    discover: function (params) {
      var list = ITEMS.slice();
      if (params.media_type && params.media_type !== "all") list = list.filter(function (i) { return i.media_type === params.media_type; });
      if (params.provider) list = list.filter(function (i) { return i._providers.indexOf(Number(params.provider)) >= 0; });
      if (params.genre) list = list.filter(function (i) { return i.genre_ids.indexOf(Number(params.genre)) >= 0; });
      if (params.year) list = list.filter(function (i) { return String(i.year) === String(params.year); });
      if (params.origin_country) list = list.filter(function (i) { return i._origin === params.origin_country; });
      var s = params.sort_by || "popularity.desc";
      list.sort(function (a, b) {
        if (s === "vote_average.desc") return b.vote_average - a.vote_average;
        if (s === "release_date.desc") return b.year - a.year;
        if (s === "release_date.asc") return a.year - b.year;
        if (s === "title.asc") return a.title.localeCompare(b.title);
        return b._popularity - a._popularity;
      });
      return delay(paginate(list, params.page || 1, 20));
    },
    getCollection: function (id) {
      var c = COLLECTIONS.filter(function (x) { return x.id === Number(id); })[0];
      if (!c) return Promise.reject(new ApiError("not_found", "Collection not found"));
      return delay({
        id: c.id, name: c.name, overview: c.overview, poster_path: null, backdrop_path: c.backdrop_path,
        parts: c.itemKeys.map(function (k) { return clean(byKey[k]); }).filter(Boolean)
      }, 300);
    },
    getPlayback: function () {
      return delay({ playable: false, reason: "not_authorized", sources: [] }, 350);
    },
    getHealth: function () {
      return delay({ status: "ok", tmdb_configured: false, playback_configured: false });
    }
  };

  /* ================= 错误类型 ================= */
  function ApiError(code, message) {
    this.code = code; this.message = message || code; this.name = "ApiError";
  }
  ApiError.prototype = Object.create(Error.prototype);

  /* ================= 真实接口实现（后端就绪后切换） ================= */
  function httpGet(path) {
    var url = (CFG.apiBase || "") + path;
    return fetch(url, { headers: { "Accept": "application/json" } }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var e = (data && data.error) || {};
          throw new ApiError(e.code || ("http_" + res.status), e.message || "Request failed");
        }
        return data;
      });
    }).catch(function (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError("tmdb_upstream_error", "Network error. Please check your connection and retry.");
    });
  }
  function qs(params) {
    var parts = [];
    Object.keys(params).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") parts.push(k + "=" + encodeURIComponent(params[k]));
    });
    return parts.length ? "?" + parts.join("&") : "";
  }

  var RealApi = {
    getHome: function () { return httpGet("/api/home" + qs({ language: curLang(), region: CFG.region })); },
    getDetail: function (type, id) { return httpGet("/api/detail/" + type + "/" + id + qs({ language: curLang() })); },
    search: function (q, mediaType, page) { return httpGet("/api/search" + qs({ q: q, media_type: mediaType || "all", page: page || 1, language: curLang() })); },
    discover: function (p) {
      p = p || {};
      function one(mt) {
        return httpGet("/api/discover" + qs({
          media_type: mt, provider: p.provider, genre: p.genre, year: p.year,
          origin_country: p.origin_country, sort_by: p.sort_by || "popularity.desc",
          page: p.page || 1, region: CFG.region, language: curLang()
        }));
      }
      if (!p.media_type || p.media_type === "all") {
        return httpGet("/api/discover" + qs({
          media_type: "all", provider: p.provider, genre: p.genre, year: p.year,
          origin_country: p.origin_country, sort_by: p.sort_by || "popularity.desc",
          page: p.page || 1, region: CFG.region, language: curLang()
        })).catch(function (err) {
          if (!(err instanceof ApiError) || err.code !== "invalid_params") throw err;
          return Promise.all([one("movie"), one("tv")]).then(function (rs) {
            var results = [];
            rs.forEach(function (r) { results = results.concat((r && r.results) || []); });
            return { page: p.page || 1, total_pages: Math.max((rs[0] && rs[0].total_pages) || 1, (rs[1] && rs[1].total_pages) || 1), total_results: ((rs[0] && rs[0].total_results) || 0) + ((rs[1] && rs[1].total_results) || 0), results: results };
          });
        });
      }
      return one(p.media_type);
    },
    getCollection: function (id) { return httpGet("/api/collection/" + id + qs({ language: curLang() })); },
    getPlayback: function (p) { return httpGet("/api/playback" + qs(p)); },
    getHealth: function () { return httpGet("/api/health"); }
  };

  /* ================= 防御性归一化（兼容后端两种形状） ================= */
  function isPlainObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function numOrNull(v) { if (v === null || v === undefined || v === "") return null; var n = Number(v); return isFinite(n) ? n : null; }
  function strOrEmpty(v) { return v == null ? "" : String(v); }
  /* 预告归一化：只信任精确的 HTTPS 视频主机；YouTube key 必须为标准 11 字符。 */
  var YT_KEY_RE = /^[A-Za-z0-9_-]{11}$/;
  var VIMEO_KEY_RE = /^\d{5,15}$/;
  function safeHttpsUrl(v) {
    if (typeof v !== "string") return null;
    var u = v.trim();
    if (!u || !/^https:\/\//i.test(u)) return null;
    try {
      var p = new URL(u);
      if (!p.hostname || p.username || p.password || (p.port && p.port !== "443")) return null;
      return p.href;
    } catch (e) { return null; }
  }
  function youtubeHost(host) {
    host = String(host || "").toLowerCase();
    return host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com" ||
      host === "youtu.be" || host === "youtube-nocookie.com" || host === "www.youtube-nocookie.com";
  }
  function hasYoutubeHost(v) {
    var u = safeHttpsUrl(v);
    if (!u) return false;
    try { return youtubeHost(new URL(u).hostname); } catch (e) { return false; }
  }
  function youtubeKeyFromUrl(v, allowNoCookie) {
    var u = safeHttpsUrl(v);
    if (!u) return null;
    try {
      var p = new URL(u), host = p.hostname.toLowerCase(), key = null;
      if (!youtubeHost(host) || (!allowNoCookie && (host === "youtube-nocookie.com" || host === "www.youtube-nocookie.com"))) return null;
      if (host === "youtu.be") key = p.pathname.slice(1);
      else if (p.pathname === "/watch") key = p.searchParams.get("v");
      else {
        var m = p.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/);
        if (m) key = m[1];
      }
      return key && YT_KEY_RE.test(key) ? key : null;
    } catch (e) { return null; }
  }
  function vimeoKeyFrom(v) {
    if (typeof v === "string" && VIMEO_KEY_RE.test(v.trim())) return v.trim();
    var u = safeHttpsUrl(v);
    if (!u) return null;
    try {
      var p = new URL(u), host = p.hostname.toLowerCase();
      if (host !== "vimeo.com" && host !== "www.vimeo.com" && host !== "player.vimeo.com") return null;
      var m = p.pathname.match(/^\/(?:video\/)?(\d{5,15})\/?$/);
      return m ? m[1] : null;
    } catch (e) { return null; }
  }
  function youtubeEmbedUrl(v, key) {
    if (typeof v !== "string" || !v.trim()) return null;
    var u = safeHttpsUrl(v);
    if (!u) return null;
    try {
      var p = new URL(u), host = p.hostname.toLowerCase();
      if ((host !== "youtube-nocookie.com" && host !== "www.youtube-nocookie.com") || !/^\/embed\/[A-Za-z0-9_-]{11}\/?$/.test(p.pathname)) return null;
      var embeddedKey = p.pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})\/?$/)[1];
      return embeddedKey === key ? "https://www.youtube-nocookie.com/embed/" + key : null;
    } catch (e) { return null; }
  }
  function youtubeSourceHostOk(v) {
    if (!v) return true;
    var u = safeHttpsUrl(v);
    if (!u) return false;
    try { return youtubeHost(new URL(u).hostname); } catch (e) { return false; }
  }
  function vimeoSourceHostOk(v) {
    if (!v) return true;
    var u = safeHttpsUrl(v);
    if (!u) return false;
    try {
      var host = new URL(u).hostname.toLowerCase();
      return host === "vimeo.com" || host === "www.vimeo.com" || host === "player.vimeo.com";
    } catch (e) { return false; }
  }
  function trailerFromVideoObj(v) {
    if (!isPlainObj(v)) return null;
    var site = String(v.site || "").toLowerCase();
    var rawUrl = typeof v.url === "string" ? v.url : "";
    var keyProvided = v.key !== undefined && v.key !== null && String(v.key).trim() !== "";
    var rawKey = keyProvided ? String(v.key).trim() : null;
    var vType = v.type != null ? String(v.type) : null;
    var vOfficial = v.official === true;
    var sourceIsYoutube = site === "youtube" || site === "youtube-nocookie" || hasYoutubeHost(rawUrl);
    if (sourceIsYoutube) {
      if (site && site !== "youtube" && site !== "youtube-nocookie") return null;
      if (!youtubeSourceHostOk(rawUrl)) return null;
      if (keyProvided && !YT_KEY_RE.test(rawKey)) return null;
      var yk = keyProvided ? rawKey : (youtubeKeyFromUrl(rawUrl, true) || youtubeKeyFromUrl(v.embed_url, true));
      if (!yk) return null;
      var embed = youtubeEmbedUrl(v.embed_url, yk);
      return { kind: "youtube", url: embed || "https://www.youtube-nocookie.com/embed/" + yk, key: yk, site: "YouTube", type: vType, official: vOfficial, name: v.name != null ? String(v.name) : null, published_at: v.published_at != null ? String(v.published_at) : null, thumbnail: safeHttpsUrl(v.thumbnail) };
    }
    if (site === "vimeo" || !!vimeoKeyFrom(rawUrl)) {
      if (site && site !== "vimeo") return null;
      if (!vimeoSourceHostOk(rawUrl)) return null;
      var vk = vimeoKeyFrom(rawKey) || vimeoKeyFrom(rawUrl);
      if (!vk) return null;
      return { kind: "vimeo", url: "https://player.vimeo.com/video/" + vk, key: vk, site: "Vimeo", type: vType, official: vOfficial };
    }
    var fu = safeHttpsUrl(rawUrl);
    if (!fu) return null;
    var typeStr = String(v.type || "").toLowerCase();
    var isHls = /\.m3u8(\?|$)/i.test(fu) || typeStr.indexOf("hls") >= 0 || typeStr.indexOf("m3u8") >= 0;
    return { kind: "file", url: fu, key: rawKey, site: site || null, type: vType, official: vOfficial, _hls: isHls };
  }
  function trailerTypeRank(v) {
    var typeStr = String((v && v.type) || "").toLowerCase();
    if (typeStr === "trailer") return 3;
    if (typeStr === "teaser") return 2;
    if (typeStr === "clip") return 1;
    return 0;
  }
  function normalizeTrailer(it) {
    if (!isPlainObj(it)) return null;
    var candidates = [], order = 0;
    function push(v) {
      var t = trailerFromVideoObj(v);
      if (t) candidates.push({ v: v, t: t, rank: trailerTypeRank(v), official: v.official === true ? 1 : 0, size: numOrNull(v.size), order: order });
      order++;
    }
    if (Array.isArray(it.videos)) it.videos.forEach(push);
    if (isPlainObj(it.trailer)) push(it.trailer);
    if (isPlainObj(it.video)) push(it.video);
    if (Array.isArray(it.trailers)) it.trailers.forEach(function (x) { push(isPlainObj(x) ? x : { url: x }); });
    ["trailer_url", "preview_url", "preview_video_url"].forEach(function (f) {
      if (typeof it[f] === "string" && it[f]) push({ url: it[f] });
    });
    if (!candidates.length) return null;
    candidates.sort(function (a, b) {
      return b.rank - a.rank || b.official - a.official ||
        ((a.size == null && b.size == null) ? a.order - b.order : (a.size == null ? 1 : (b.size == null ? -1 : b.size - a.size))) || a.order - b.order;
    });
    return candidates[0].t;
  }
  /* Hero 预览候选列表（后端最终口径）：hero 每项 trailers 数组（最多 3 条、按 key 去重、
     后端已按 Trailer>Teaser>Clip 与 official 排序，第一条即首选）为准；trailer 单条仅作
     兜底去重合并。仍防御兼容 candidates / trailer_candidates 旧字段名。name 含
     Fan Edit/Fan Trailer/Fan-Made/Unofficial 的条目在前端也降权到末尾（后端已排除，
     此处仅兜底，不丢弃以免误杀全部）。仅 Hero 列表项使用；详情 trailers 逻辑保持不变。 */
  function normalizeTrailerCandidates(it, primary) {
    if (!isPlainObj(it)) return primary ? [primary] : [];
    var seen = Object.create(null), out = [];
    function dedupeKey(t) { return t && t.key ? ("k:" + t.key) : (t && t.url ? ("u:" + t.url) : null); }
    function add(t) {
      if (!t) return;
      var dk = dedupeKey(t);
      if (dk) { if (seen[dk]) return; seen[dk] = true; }
      out.push(t);
    }
    ["trailers", "candidates", "trailer_candidates"].forEach(function (f) {
      if (!Array.isArray(it[f])) return;
      it[f].forEach(function (x) { add(trailerFromVideoObj(isPlainObj(x) ? x : { url: x })); });
    });
    add(primary);
    if (out.length < 2) return out;
    var head = out[0], rest = out.slice(1);
    rest.sort(function (a, b) {
      var fa = /fan|unofficial/i.test(a.name || "") ? 1 : 0, fb = /fan|unofficial/i.test(b.name || "") ? 1 : 0;
      if (fa !== fb) return fa - fb;
      var oa = a.official === true ? 1 : 0, ob = b.official === true ? 1 : 0;
      return ob - oa;
    });
    return [head].concat(rest);
  }
  function normalizeMediaItem(it) {
    if (!isPlainObj(it) || it.id == null) return null;
    var y = numOrNull(it.year);
    if (y === null && it.release_date) { var m = String(it.release_date).match(/^(\d{4})/); if (m) y = Number(m[1]); }
    var primaryTrailer = normalizeTrailer(it);
    var heroCandidates = normalizeTrailerCandidates(it, primaryTrailer);
    return { id: it.id, media_type: it.media_type === "tv" ? "tv" : "movie", title: strOrEmpty(it.title), poster_path: typeof it.poster_path === "string" ? it.poster_path : null, backdrop_path: typeof it.backdrop_path === "string" ? it.backdrop_path : null, year: y, release_date: it.release_date || null, vote_average: numOrNull(it.vote_average), genre_ids: Array.isArray(it.genre_ids) ? it.genre_ids.map(Number).filter(isFinite) : [], overview: strOrEmpty(it.overview), trailer: primaryTrailer, trailers: heroCandidates, trailerCandidates: heroCandidates };
  }
  function normalizeListItems(list) {
    if (Array.isArray(list)) return list.map(normalizeMediaItem).filter(Boolean);
    if (list && Array.isArray(list.results)) return list.results.map(normalizeMediaItem).filter(Boolean);
    return [];
  }
  function normalizeList(data) {
    data = data || {};
    var results = normalizeListItems(data.results);
    var tr = numOrNull(data.total_results);
    return { page: numOrNull(data.page) || 1, total_pages: numOrNull(data.total_pages) || 1, total_results: tr != null ? tr : results.length, results: results, _mock: !!data._mock };
  }
  function normalizeHome(data) {
    data = data || {};
    var heroRaw = Array.isArray(data.hero) ? data.hero : (isPlainObj(data.hero) ? [data.hero] : []);
    return {
      hero: heroRaw.map(normalizeMediaItem).filter(Boolean),
      providers: (Array.isArray(data.providers) ? data.providers : []).map(function (p) { return { id: p.id, name: strOrEmpty(p.name), logo_path: p.logo_path || null }; }).filter(function (p) { return p.id != null; }),
      top10: normalizeListItems(data.top10),
      collections: (Array.isArray(data.collections) ? data.collections : []).map(function (c) { var nm = c.name || c.title || ""; return { id: c.id, name: nm, title: nm, overview: c.overview || "", poster_path: c.poster_path || null, backdrop_path: c.backdrop_path || null, item_count: c.item_count != null ? c.item_count : (Array.isArray(c.parts) ? c.parts.length : (Array.isArray(c.items) ? c.items.length : 0)) }; }).filter(function (c) { return c.id != null; }),
      rails: (Array.isArray(data.rails) ? data.rails : []).map(function (r) { return { id: r.id || "rail", title: r.title || r.name || "", items: normalizeListItems(r.items || r.results) }; }),
      _mock: !!data._mock
    };
  }
  function normalizeDetail(d) {
    var base = normalizeMediaItem(d) || { id: d && d.id, media_type: (d && d.media_type) || "movie", title: "", poster_path: null, backdrop_path: null, year: null, release_date: null, vote_average: null, genre_ids: [], overview: "", trailer: null, trailers: [] };
    base.genres = Array.isArray(d && d.genres) ? d.genres.map(function (g) { return { id: g.id, name: strOrEmpty(g.name) }; }) : [];
    base.runtime = numOrNull(d && d.runtime);
    base._seasonsMissing = !!(d && d.seasons == null);
    base.seasons = Array.isArray(d && d.seasons) ? d.seasons.filter(function (s) { return s && isFinite(Number(s.season_number)) && Number(s.season_number) >= 1 && Number(s.episode_count) > 0; }).map(function (s) { return { id: s.id || null, name: strOrEmpty(s.name), season_number: Number(s.season_number), episode_count: Number(s.episode_count) }; }) : [];
    base.status = (d && d.status) || ""; base.original_language = (d && d.original_language) || "";
    base.certification = (d && d.certification) || ""; base.created_by = (d && d.created_by) || ""; base.director = (d && d.director) || "";
    base.budget = (d && d.budget) || ""; base.box_office = (d && d.box_office) || "";
    var cast = d && d.credits && Array.isArray(d.credits.cast) ? d.credits.cast : [];
    base.credits = { cast: cast.map(function (c) { return { id: c.id || null, name: strOrEmpty(c.name), character: strOrEmpty(c.character), profile_path: typeof c.profile_path === "string" ? c.profile_path : null, order: c.order != null ? c.order : null }; }) };
    base.similar = normalizeListItems(d && d.similar);
    base.belongs_to_collection = d && d.belongs_to_collection && d.belongs_to_collection.id != null ? { id: d.belongs_to_collection.id, name: d.belongs_to_collection.name || d.belongs_to_collection.title || "" } : null;
    base.images = { backdrops: d && d.images && Array.isArray(d.images.backdrops) ? d.images.backdrops : [] };
    base._mock = !!(d && d._mock);
    base.trailers = (Array.isArray(d && d.trailers) ? d.trailers.map(function (v) {
      return isPlainObj(v) ? trailerFromVideoObj(v) : null;
    }).filter(Boolean) : []).slice(0, 3);
    return base;
  }
  function normalizeCollection(data) {
    data = data || {};
    var nm = data.name || data.title || "";
    var items = normalizeListItems(data.parts || data.items || data.results);
    return { id: data.id, name: nm, title: nm, overview: strOrEmpty(data.overview), poster_path: data.poster_path || null, backdrop_path: data.backdrop_path || null, items: items, parts: items, _mock: !!data._mock };
  }
  function normalizePlayback(data) {
    data = data || {};
    var sources = (Array.isArray(data.sources) ? data.sources : []).map(function (s) {
      if (!s || typeof s.url !== "string") return null;
      var u = s.url.trim();
      if (!/^https:\/\//i.test(u)) return null;
      var tp = String(s.type || "iframe").toLowerCase();
      if (tp !== "iframe" && tp !== "hls" && tp !== "mp4") tp = "iframe";
      return { id: s.id || s.provider_id || null, provider_id: s.provider_id || s.id || null, provider_name: s.provider_name || s.label || s.name || null, label: s.label || s.provider_name || s.name || s.provider_id || s.id || null, type: tp, url: u };
    }).filter(Boolean);
    return { playable: data.playable === true && sources.length > 0, _rawPlayable: data.playable === true, reason: data.reason || (data.playable === true ? "ok" : "not_authorized"), sources: sources };
  }
  var ApiRaw = CFG.useMock ? MockApi : RealApi;
  var Api = {
    getHome: function () { return ApiRaw.getHome().then(normalizeHome); },
    getDetail: function (t, id) { return ApiRaw.getDetail(t, id).then(normalizeDetail); },
    search: function (q, mt, p) { return ApiRaw.search(q, mt, p).then(normalizeList); },
    discover: function (p) { return ApiRaw.discover(p).then(normalizeList); },
    getCollection: function (id) { return ApiRaw.getCollection(id).then(normalizeCollection); },
    getPlayback: function (p) { return ApiRaw.getPlayback(p).then(normalizePlayback); },
    getHealth: function () { return ApiRaw.getHealth(); }
  };

  window.JTG = {
    Api: Api, ApiError: ApiError, GENRES: GENRES, GENRES_ZH: GENRES_ZH, genreNameOf: genreNameOf, getLanguage: curLang, PROVIDERS: CFG.useMock ? PROVIDERS : [],
    COLLECTIONS_META: COLLECTIONS, langName: langName, fmtDate: fmtDate,
    // TMDB relative image paths use the public image CDN; complete HTTPS URLs pass through.
    // Bundled assets are supported for mock mode; missing/invalid paths use the title fallback.
    imgUrl: function (path, size) {
      if (!path || typeof path !== "string") return null;
      if (/^https:\/\//i.test(path) || /^assets\/[a-z0-9-]+\.(jpg|png|webp)$/i.test(path)) return path;
      if (/^\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(path)) return "https://image.tmdb.org/t/p/" + (size || "w500") + path;
      return null;
    },
    mockItemByKey: function (key) { var it = byKey[key]; return it ? clean(it) : null; }
  };
})();
