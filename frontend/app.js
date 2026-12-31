/* NetFilm 前端
 * 数据层见 data.js（mock 与真实接口同构）；播放只消费后端 /api/playback 的已授权 sources。
 * 路由：#/ 首页 | #/movies #/shows #/anime #/discover 筛选 | #/search 搜索
 *       #/movie/{id} #/tv/{id} 详情 | #/collection/{id} 合集 | #/mylist 我的清单 */
(function () {
  "use strict";
  var J = window.JTG;
  var Api = J.Api;

  /* ---------------- 工具 ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function escAttr(s) { return esc(s).replace(/"/g, "&quot;"); }
  function authorizedIframeUrl(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      var u = new URL(value.trim());
      if (u.protocol !== "https:" || !u.hostname || u.username || u.password) return "";
      return u.href;
    } catch (e) { return ""; }
  }
  function keyOf(it) { return it.media_type + ":" + it.id; }
  function detailHash(it) { return "#/" + it.media_type + "/" + it.id; }
  function posterUrl(it) { return J.imgUrl(it.poster_path, "w500"); }
  function backdropUrl(it, size) { return J.imgUrl(it.backdrop_path || it.poster_path, size || "w1280"); }
  function voteText(it) { if (!it || it.vote_average == null || it.vote_average === "") return "\u2014"; var n = Number(it.vote_average); return isFinite(n) ? n.toFixed(1) : "\u2014"; }
  function yearText(it) { return it && it.year != null && it.year !== "" ? String(it.year) : ""; }
  function validSeasonsOf(d) { return ((d && d.seasons) || []).filter(function (s) { return s && Number(s.season_number) >= 1 && Number(s.episode_count) > 0; }); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }
  function parseQuery(qs) {
    var out = {};
    (qs || "").split("&").forEach(function (p) {
      if (!p) return;
      var kv = p.split("=");
      out[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || "").replace(/\+/g, " "));
    });
    return out;
  }
  function buildQuery(params) {
    var parts = [];
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v !== undefined && v !== null && v !== "") parts.push(k + "=" + encodeURIComponent(v));
    });
    return parts.join("&");
  }

  /* ---------------- 图标 ---------------- */
  function svg(paths, vb) {
    return '<svg viewBox="' + (vb || "0 0 24 24") + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + "</svg>";
  }
  var I = {
    home: svg('<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>'),
    film: svg('<rect x="2" y="2" width="20" height="20" rx="2.18"/><path d="M7 2v20M17 2v20M2 12h20M2 7h5M2 17h5M17 17h5M17 7h5"/>'),
    tv: svg('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="m17 2-5 5-5-5"/>'),
    sparkles: svg('<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/>'),
    search: svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'),
    settings: svg('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72c0 .8.87 1.3 1.56.88l10.5-6.86a1.04 1.04 0 0 0 0-1.76L9.56 4.26A1.03 1.03 0 0 0 8 5.14z"/></svg>',
    plus: svg('<path d="M5 12h14M12 5v14"/>'),
    check: svg('<path d="M20 6 9 17l-5-5"/>'),
    info: svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
    star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.123 2.123 0 0 0 1.597-1.16z"/></svg>',
    chevDown: svg('<path d="m6 9 6 6 6-6"/>'),
    chevRight: svg('<path d="m9 18 6-6-6-6"/>'),
    arrowLeft: svg('<path d="m12 19-7-7 7-7M19 12H5"/>'),
    x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
    download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'),
    volumeX: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'),
    volume2: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>'),
    alertTri: svg('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>'),
    alertCircle: svg('<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>'),
    playSlash: svg('<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/><path d="M10 8.5v7l6-3.5z"/>'),
    listX: svg('<path d="M11 6h9M11 12h9M11 18h9"/><path d="m3 6 2 2 4-4M3 18l2 2 4-4"/>'),
    bookmark: svg('<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>'),
    image: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>'),
    tomato: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13.5" r="8" fill="#EF4444"/><path d="M12 5.5c.8-1.6 2.6-2.4 4.5-2.3-.3 1.7-1.6 3-3.3 3.3M12 5.5C11.2 3.9 9.4 3.1 7.5 3.2c.3 1.7 1.6 3 3.3 3.3M12 5.5V3" stroke="#22C55E" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>',
    popcorn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8.5h12l-1.4 12a1.6 1.6 0 0 1-1.6 1.4H9A1.6 1.6 0 0 1 7.4 20.5z" fill="#FB923C"/><path d="M7.5 8.5c-.8-1.6.2-3 1.7-3.2C9 6.9 8.6 8 7.5 8.5zm3.2-.3c-.6-1.7.6-3.2 2.1-3.4-.1 1.7-.8 3-2.1 3.4zm3.4.3c-.9-1.5-.1-3.1 1.4-3.5.2 1.6-.3 3-1.4 3.5z" fill="#FDE68A"/><path d="M9.5 12v6M12 12v6.5M14.5 12v6" stroke="#9A3412" stroke-width="1.4" stroke-linecap="round"/></svg>'
  };

  /* ---------------- 国际化（默认中文，可切换英文） ---------------- */
  var I18N = {
    "zh-CN": {
      home:"首页",movies:"电影",shows:"剧集",anime:"动漫",mylist:"我的清单",search:"搜索",settings:"设置",language:"语言",chinese:"中文",english:"English",switchLang:"切换语言",
      goBack:"返回",backHome:"NetFilm 首页",play:"播放",movieBadge:"电影",tvBadge:"剧集",moreDetails:"详情",goSlide:"转到第 {n} 张",
      browseProvider:"按平台浏览",browseTitles:"浏览 {name} 的影片",top10:"今日 Top 10",top10Aria:"今日 Top 10",
      collections:"合集",continueWatching:"继续观看",continueList:"继续观看列表",seeAll:"查看全部",scrollRight:"向右滚动",hlist:"横向列表",
      featured:"焦点推荐",noFeaturedT:"暂无焦点影片",noFeatured:"暂无焦点影片 — 可在下方继续浏览。",
      soundOn:"开启声音",soundOff:"关闭声音",trailerLabel:"预告片",
      addList:"加入我的清单",removeList:"从我的清单移除",addedList:"已加入我的清单",removedList:"已从我的清单移除",
      reduceMotion:"减少动效",motionOn:"已开启减少动效",motionOff:"已关闭减少动效",
      errTitle:"出错了",notFoundTitle:"未找到",notFoundPage:"找不到此页面，请返回首页。",retry:"重试",backToHome:"返回首页",
      err_tmdb_not_configured:"目录服务尚未配置，请稍后再来。",
      err_tmdb_upstream_error:"无法连接目录服务，请检查网络后重试。",
      err_rate_limited:"请求太频繁，请稍等片刻后重试。",
      err_not_found:"未找到该影片，它可能已被下架。",
      err_invalid_params:"请求不完整，请重试。",
      err_generic:"服务器出了点问题，请重试。",
      allGenres:"全部类型",allYears:"全部年份",allProviders:"全部平台",allCountries:"全部国家",
      genre:"类型",year:"年份",sort:"排序",provider:"平台",country:"国家",filters:"筛选",
      sort_popularity:"热度最高",sort_vote:"评分最高",sort_newest:"年份最新",sort_oldest:"年份最早",sort_name:"名称 A–Z",
      c_US:"美国",c_GB:"英国",c_JP:"日本",c_KR:"韩国",c_FR:"法国",c_DE:"德国",c_IN:"印度",c_CN:"中国",c_CA:"加拿大",c_AU:"澳大利亚",
      clearFilters:"清除筛选",filteredBy:"当前筛选：",loadMore:"加载更多",reachedEnd:"已显示全部",
      titlesOne:"部影片",titlesOther:"部影片",
      noMatchT:"没有符合筛选条件的影片",noMatch:"试试换个类型、年份或平台，或清除筛选重新开始。",
      loadMoreFail:"加载更多失败，请重试。",
      discAnimeT:"动漫",discAnimeS:"来自日本等地的动画剧集。",discShowsT:"剧集",discShowsS:"值得一试的热门剧集。",discBrowseT:"浏览",discBrowseS:"电影与剧集，一站浏览。",discMoviesT:"电影",discMoviesS:"热门电影，随意浏览。",
      readyAdventure:"准备好开启冒险了吗？",searchLabel:"搜索电影和剧集",searchPh:"搜索电影、剧集、动漫…",clearSearch:"清除搜索",popularSearches:"热门搜索",filterByType:"按类型筛选",
      typeAll:"全部",typeMovie:"电影",typeTv:"剧集",trendingToday:"今日热门",resultsFor:"“{q}” 的搜索结果",
      noResultsT:"没有找到与“{q}”相关的结果",noResults:"试试其他关键词，或浏览下方热门内容。",
      loadMoreResultsFail:"加载更多结果失败，请重试。",
      cast:"演职员",similar:"相似影片",detailsAria:"详细信息",status:"状态",languageLbl:"语言",released:"上映日期",runtime:"时长",minutes:"分钟",seasonsLbl:"季数",seasonOne:"季",seasonOther:"季",episodesLbl:"集数",certification:"分级",budget:"预算",boxOffice:"票房",
      tmdbRating:"TMDB 评分",creator:"创作者",director:"导演",readMore:"展开",showLess:"收起",downloadsNA:"此版本暂不支持下载",
      noEpisodes:"暂无可用分集",episodesFail:"分集信息加载失败，请刷新页面重试。",
      episodes:"分集",season:"季",episode:"集",seasonOpt:"第 {n} 季",episodeOpt:"第 {n} 集",noSeasons:"暂无可用季",
      collectionLbl:"合集",moreIn:"更多：{name}",watchSaga:"按顺序观看本系列",collectionFallback:"合集",
      savedOne:"部已收藏影片",savedOther:"部已收藏影片",nothingSavedT:"暂无收藏",nothingSaved:"还没有收藏 — 点击任意影片的 + 即可保存在这里。",browseMovies:"浏览电影",removeFromList:"将《{t}》从我的清单移除",
      loading:"加载中",gettingReady:"正在准备视频",gettingReadySub:"通常需要几秒钟。",playerLbl:"播放器：{t}",backDetails:"返回详情",servers:"线路",
      loadFailedT:"视频加载失败",loadFailed:"授权线路加载失败，请重试或切换其他线路。",loadFailedReq:"播放请求失败（加载失败），请重试。这与没有授权播放源不同。",
      noSourceT:"无授权播放源",noSource:"该影片暂无后端授权的播放源，请稍后再试或浏览相似影片。",serverNA:"此线路不可用",serverNAPick:"请在上方选择其他线路。",
      browseSimilar:"浏览相似影片",playerTitle:"播放器",serverN:"线路 {n}",unavailable:"不可用",continueBadge:"继续观看",
      footerNote:"本演示站的部分目录信息可能为模拟数据。仅当后端提供明确授权的播放源时才可播放；本站不托管任何视频文件。",footerRights:"如有版权问题，请联系站点运营者。",footerAria:"页脚",
      statusReleased:"已上映",statusReturning:"连载中",statusCanceled:"已完结",statusEnded:"已完结",statusPlanned:"筹备中",statusInProduction:"制作中",statusPilot:"试播集",status_postponed:"已延期"
    },
    "en-US": {
      home:"Home",movies:"Movies",shows:"Shows",anime:"Anime",mylist:"My List",search:"Search",settings:"Settings",language:"Language",chinese:"中文",english:"English",switchLang:"Switch language",
      goBack:"Go back",backHome:"NetFilm home",play:"Play",movieBadge:"MOVIE",tvBadge:"TV",moreDetails:"More details about {t}",goSlide:"Go to slide {n}",
      browseProvider:"Browse by Provider",browseTitles:"Browse {name} titles",top10:"Top 10 on NetFilm today",top10Aria:"Top 10 today",
      collections:"Collections",continueWatching:"Continue Watching",continueList:"Continue Watching list",seeAll:"See all",scrollRight:"Scroll right",hlist:"horizontal list",
      featured:"Featured titles",noFeaturedT:"No featured title right now",noFeatured:"Featured titles are unavailable at the moment — browse below.",
      soundOn:"Turn sound on",soundOff:"Turn sound off",trailerLabel:"Trailer",
      addList:"Add to My List",removeList:"Remove from My List",addedList:"Added to My List",removedList:"Removed from My List",
      reduceMotion:"Reduce motion",motionOn:"Reduce motion on",motionOff:"Reduce motion off",
      errTitle:"Something went wrong",notFoundTitle:"Not found",notFoundPage:"This page could not be found. Return to the home page.",retry:"Retry",backToHome:"Back to home",
      err_tmdb_not_configured:"The catalog service isn't configured yet. Please check back soon.",
      err_tmdb_upstream_error:"We couldn't reach the catalog. Check your connection and try again.",
      err_rate_limited:"Too many requests right now. Please wait a moment and try again.",
      err_not_found:"This title couldn't be found. It may have been removed from the catalog.",
      err_invalid_params:"That request was incomplete. Please try again.",
      err_generic:"Something went wrong on our side. Please try again.",
      allGenres:"All Genres",allYears:"All Years",allProviders:"All Providers",allCountries:"All Countries",
      genre:"Genre",year:"Year",sort:"Sort",provider:"Provider",country:"Country",filters:"Filters",
      sort_popularity:"Most Popular",sort_vote:"Top Rated",sort_newest:"Newest",sort_oldest:"Oldest",sort_name:"Name A–Z",
      c_US:"United States",c_GB:"United Kingdom",c_JP:"Japan",c_KR:"South Korea",c_FR:"France",c_DE:"Germany",c_IN:"India",c_CN:"China",c_CA:"Canada",c_AU:"Australia",
      clearFilters:"Clear filters",filteredBy:"Filtered by: ",loadMore:"Load more",reachedEnd:"You have reached the end",
      titlesOne:" title",titlesOther:" titles",
      noMatchT:"No titles match these filters",noMatch:"Try a different genre, year, or provider — or clear the filters to start over.",
      loadMoreFail:"Couldn't load more titles. Please retry.",
      discAnimeT:"Anime",discAnimeS:"Animated series from Japan and beyond.",discShowsT:"Shows",discShowsS:"Popular series worth your time.",discBrowseT:"Browse",discBrowseS:"Movies and shows, all in one place.",discMoviesT:"Movies",discMoviesS:"Popular movies, ready to browse.",
      readyAdventure:"Ready for an adventure?",searchLabel:"Search movies and shows",searchPh:"Search movies, shows, anime…",clearSearch:"Clear search",popularSearches:"Popular searches",filterByType:"Filter by type",
      typeAll:"All",typeMovie:"Movies",typeTv:"Shows",trendingToday:"Trending Today",resultsFor:"Search Results for “{q}”",
      noResultsT:"No results for “{q}”",noResults:"Try a different spelling or browse trending below.",
      loadMoreResultsFail:"Couldn't load more results. Please retry.",
      cast:"Cast",similar:"Similar titles",detailsAria:"Details",status:"Status",languageLbl:"Language",released:"Released",runtime:"Runtime",minutes:"min",seasonsLbl:"Seasons",seasonOne:" Season",seasonOther:" Seasons",episodesLbl:"Episodes",certification:"Certification",budget:"Budget",boxOffice:"Box Office",
      tmdbRating:"TMDB rating",creator:"Creator",director:"Director",readMore:"Read More",showLess:"Show Less",downloadsNA:"Downloads aren't available in this build",
      noEpisodes:"No episodes are available for this title yet.",episodesFail:"Episode information failed to load. Please retry the page.",
      episodes:"Episodes",season:"Season",episode:"Episode",seasonOpt:"Season {n}",episodeOpt:"Episode {n}",noSeasons:"No seasons available",
      collectionLbl:"Collection",moreIn:"More in {name}",watchSaga:"Watch the saga in order",collectionFallback:"Collection",
      savedOne:" saved title",savedOther:" saved titles",nothingSavedT:"Nothing saved yet",nothingSaved:"Nothing saved yet — tap + on any title to keep it here.",browseMovies:"Browse movies",removeFromList:"Remove {t} from My List",
      loading:"Loading",gettingReady:"Getting your video ready",gettingReadySub:"This usually takes a few seconds.",playerLbl:"Player: {t}",backDetails:"Back to details",servers:"Servers",
      loadFailedT:"Couldn't load this video",loadFailed:"The authorized source failed to load. Please retry or pick another server.",loadFailedReq:"The playback request failed. Please retry — this is different from having no authorized source.",
      noSourceT:"No authorized source available",noSource:"This title has no authorized playback source from the backend right now. Try again later or browse similar titles.",serverNA:"This server is unavailable",serverNAPick:"Pick a different server above.",
      browseSimilar:"Browse similar",playerTitle:"Player",serverN:"Server {n}",unavailable:"unavailable",continueBadge:"Continue",
      footerNote:"Catalog information on this demo may include mock data. Playback is available only for sources explicitly authorized by the backend; this site does not host video files.",footerRights:"For rights inquiries, please contact the site operator.",footerAria:"Footer",
      statusReleased:"Released",statusReturning:"Returning Series",statusCanceled:"Canceled",statusEnded:"Ended",statusPlanned:"Planned",statusInProduction:"In Production",statusPilot:"Pilot",status_postponed:"Postponed"
    }
  };
  var RAIL_TITLES_ZH = { "trending":"热门推荐", "popular-movies":"热门电影", "popular-tv":"热门剧集", "popular-series":"热门剧集", "popular":"热门推荐", "top-rated":"高分佳作", "top-rated-movies":"高分电影", "top-rated-tv":"高分剧集", "top-rated-series":"高分剧集", "action":"动作冒险", "animation":"动画精选", "anime":"热门动漫", "popular-anime":"热门动漫", "tv":"热门剧集", "now-playing":"正在上映", "upcoming":"即将上映", "airing-today":"今日播出", "on-the-air":"正在热播" };
  var RAIL_TITLES_EN = { "trending":"Trending Now", "popular-movies":"Popular Movies", "popular-tv":"Popular TV", "popular-series":"Popular TV", "popular":"Trending Now", "top-rated":"Top Rated", "top-rated-movies":"Top Rated Movies", "top-rated-tv":"Top Rated TV", "top-rated-series":"Top Rated TV", "action":"Action & Adventure", "animation":"Animation Favorites", "anime":"Popular Anime", "popular-anime":"Popular Anime", "tv":"Popular TV Shows", "now-playing":"Now Playing", "upcoming":"Upcoming", "airing-today":"Airing Today", "on-the-air":"On The Air" };
  function currentLang() { return (J.getLanguage && J.getLanguage()) || "zh-CN"; }
  function isZh() { return currentLang() === "zh-CN"; }
  function t(key, vars) {
    var dict = I18N[currentLang()] || I18N["zh-CN"];
    var s = dict[key] != null ? dict[key] : (I18N["en-US"][key] || key);
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(String(vars[k])); });
    return s;
  }
  function railTitle(id, fallback) {
    var map = isZh() ? RAIL_TITLES_ZH : RAIL_TITLES_EN;
    return map[id] || fallback || "";
  }
  function statusText(st) {
    if (!st) return "—";
    var k = "status" + String(st).replace(/[^A-Za-z]/g, "");
    if (I18N[currentLang()][k]) return t(k);
    var map = { Released:"statusReleased", "Returning Series":"statusReturning", Canceled:"statusCanceled", Ended:"statusEnded", Planned:"statusPlanned", "In Production":"statusInProduction", Pilot:"statusPilot", Postponed:"status_postponed" };
    return map[st] ? t(map[st]) : st;
  }
  function applyLang() {
    var lang = currentLang();
    document.documentElement.lang = lang === "zh-CN" ? "zh-CN" : "en";
    document.title = isZh() ? "NetFilm — 电影与剧集" : "NetFilm — Movies & Shows";
  }
  function setLanguage(lang) {
    try { localStorage.setItem("jtgflix-lang", JSON.stringify(lang)); } catch (e) {}
    if (window.JTGFLIX_CONFIG) window.JTGFLIX_CONFIG.language = lang;
    var query = currentRoute && currentRoute.name === "search" ? (($('#search-input') || {}).value || "") : null;
    var searchType = currentRoute && currentRoute.name === "search" ? searchState.type : "all";
    applyLang();
    renderShell();
    if (playerCtx) closePlayer(true);
    render();
    if (query !== null) {
      var input = $("#search-input");
      if (input) { input.value = query; var clear = $("#search-clear"); if (clear) clear.style.display = query ? "inline-flex" : "none"; }
      searchState.type = searchType;
      $$(".type-chip").forEach(function (c) { c.classList.toggle("active", c.getAttribute("data-type") === searchType); });
      if (query) runSearch(query, true);
    }
  }
  function langToggleHTML(cls) {
    var zh = isZh();
    return '<button type="button" class="' + (cls || "lang-toggle") + '" data-action="toggle-lang" aria-label="' + escAttr(t("switchLang")) + '" title="' + escAttr(t("switchLang")) + '"><span class="' + (zh ? "active" : "") + '">中文</span><span class="lang-sep" aria-hidden="true">/</span><span class="' + (!zh ? "active" : "") + '">EN</span></button>';
  }

  /* ---------------- 本地存储：My List / 历史 / 设置 ---------------- */
  var LS_LIST = "mylist", LS_SNAP = "mylist_items", LS_HIST = "history", LS_SET = "jtg_settings";
  var itemCache = {};
  function registerItems(list) { (list || []).forEach(function (it) { if (it && it.id) itemCache[keyOf(it)] = it; }); }
  function lsGet(k, fb) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? fb : v; } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function getListKeys() { var v = lsGet(LS_LIST, []); return Array.isArray(v) ? v : []; }
  function isSaved(key) { return getListKeys().indexOf(key) >= 0; }
  function toggleSave(key) {
    var keys = getListKeys(), idx = keys.indexOf(key), snaps = lsGet(LS_SNAP, {});
    if (idx >= 0) { keys.splice(idx, 1); delete snaps[key]; var langs = lsGet("mylist_item_languages", {}); delete langs[key]; lsSet("mylist_item_languages", langs); lsSet(LS_LIST, keys); lsSet(LS_SNAP, snaps); paintSaveButtons(key); toast(t("removedList")); return false; }
    keys.unshift(key);
    if (itemCache[key]) snaps[key] = itemCache[key];
    var snapLang = lsGet("mylist_item_languages", {}); snapLang[key] = currentLang(); lsSet("mylist_item_languages", snapLang);
    lsSet(LS_LIST, keys); lsSet(LS_SNAP, snaps); paintSaveButtons(key); toast(t("addedList")); return true;
  }
  function paintSaveButtons(key) {
    var saved = isSaved(key);
    $$('[data-action="toggle-list"][data-key="' + key + '"]').forEach(function (b) {
      b.classList.toggle("is-saved", saved);
      b.setAttribute("aria-pressed", saved ? "true" : "false");
      b.setAttribute("aria-label", saved ? t("removeList") : t("addList"));
      var ic = b.querySelector(".tl-icon"); if (ic) ic.innerHTML = saved ? I.check : I.plus;
    });
  }
  function getHistory() { var v = lsGet(LS_HIST, []); return Array.isArray(v) ? v : []; }
  function recordHistory(it, season, episode) {
    var h = getHistory().filter(function (e) { return e.key !== keyOf(it); });
    h.unshift({ key: keyOf(it), item: it, season: season || null, episode: episode || null, ts: Date.now() });
    lsSet(LS_HIST, h.slice(0, 24));
  }
  function getSettings() { return lsGet(LS_SET, { reduceMotion: false }); }
  function applySettings() {
    var s = getSettings();
    document.body.classList.toggle("reduce-motion", !!s.reduceMotion);
    var sw = $("#reduce-motion-switch");
    if (sw) sw.setAttribute("aria-checked", s.reduceMotion ? "true" : "false");
  }
  function prefersReduced() {
    return document.body.classList.contains("reduce-motion") ||
      (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  /* ---------------- Toast ---------------- */
  function toast(msg) {
    var root = $("#toast-root"); if (!root) return;
    var el = document.createElement("div");
    el.className = "toast"; el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () {
      el.classList.add("leaving");
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
    }, 2400);
  }

  /* ---------------- 图片增强（懒加载淡入 + 失败占位） ---------------- */
  function enhanceImages(root) {
    $$("img", root).forEach(function (img) {
      if (img.dataset.enhanced) return;
      img.dataset.enhanced = "1";
      function onErr() {
        var card = img.closest(".media-card");
        var fb = card ? card.querySelector(".thumb-fb") : null;
        if (img.parentNode) img.parentNode.removeChild(img);
        if (fb) fb.hidden = false;
      }
      img.addEventListener("error", onErr);
      img.addEventListener("load", function () { img.classList.add("loaded"); });
      if (img.complete && img.naturalWidth > 0) img.classList.add("loaded");
      else if (img.complete && img.naturalWidth === 0 && img.src) onErr();
    });
  }

  /* ---------------- 通用组件 ---------------- */
  function saveBtnHTML(it) {
    var k = keyOf(it), saved = isSaved(k);
    return '<button type="button" class="btn-round' + (saved ? " is-saved" : "") + '" data-action="toggle-list" data-key="' + k + '" aria-pressed="' + saved + '" aria-label="' + escAttr(saved ? t("removeList") : t("addList")) + '"><span class="tl-icon">' + (saved ? I.check : I.plus) + "</span></button>";
  }
  function playBtnHTML(it, season, episode, label, disabled) {
    return '<button type="button" class="btn-play" data-action="play" data-type="' + it.media_type + '" data-id="' + it.id + '" data-title="' + escAttr(it.title || "") + '"' +
      (season ? ' data-season="' + season + '"' : "") + (episode ? ' data-episode="' + episode + '"' : "") +
      (disabled ? ' disabled aria-disabled="true"' : "") +
      ">" + I.play + "<span>" + esc(label || t("play")) + "</span></button>";
  }
  function thumbFallback(it) {
    return '<span class="thumb-fb">' + I.image + '<span class="fb-title">' + esc(it.title) + "</span></span>";
  }
  function mediaCard(it, opts) {
    opts = opts || {};
    var poster = !!opts.poster;
    var src = poster ? posterUrl(it) : (J.imgUrl(it.backdrop_path, "w780") || posterUrl(it));
    var badge = opts.badge ? '<span class="badge-now">' + esc(opts.badge) + "</span>" : "";
    var img = src ? '<img class="card-img" src="' + src + '" alt="" loading="lazy" decoding="async">' : "";
    return '<a class="media-card' + (poster ? " poster" : "") + '" href="' + detailHash(it) + '" aria-label="' + escAttr(it.title + " (" + it.year + ")") + '">' +
      thumbFallback(it) + img + badge +
      '<span class="card-grad"></span>' +
      '<span class="card-play" aria-hidden="true"><span>' + I.play + "</span></span>" +
      '<span class="card-meta"><span class="card-title">' + esc(it.title) + "</span>" +
      '<span class="card-sub">' + (yearText(it) ? "<span>" + esc(yearText(it)) + '</span><span aria-hidden="true">•</span>' : "") + I.star + "<span>" + voteText(it) + "</span></span></span></a>";
  }
  function railHTML(railId, title, items, opts) {
    opts = opts || {};
    if (!items || !items.length) return "";
    var cards = items.map(function (it) { return mediaCard(it, opts); }).join("");
    var seeAll = opts.seeAll ? '<a class="see-all" href="' + opts.seeAll + '">' + esc(t("seeAll")) + " ›</a>" : "";
    return '<section class="section wrap" aria-label="' + escAttr(title) + '">' +
      '<div class="section-head"><h2 class="section-title">' + esc(title) + "</h2>" + seeAll + "</div>" +
      '<div class="rail-wrap"><div class="rail-scroll" id="rail-' + railId + '" tabindex="0" aria-label="' + escAttr(title + " " + t("hlist")) + '">' + cards + "</div>" +
      '<button type="button" class="rail-next" data-action="scroll-rail" data-target="rail-' + railId + '" aria-label="' + escAttr(t("scrollRight")) + '">' + I.chevRight + "</button></div></section>";
  }
  function emptyState(icon, title, text, btnHTML) {
    return '<div class="empty-state"><div class="es-icon">' + icon + "</div><h3>" + esc(title) + "</h3><p>" + esc(text) + "</p>" + (btnHTML || "") + "</div>";
  }
  function errorMessage(err) {
    var code = (err && err.code) || "tmdb_upstream_error";
    return { code: code, text: I18N[currentLang()]["err_" + code] ? t("err_" + code) : t("err_generic") };
  }
  function errorPanelHTML(err, action) {
    var m = errorMessage(err);
    return '<div class="wrap"><div class="error-panel" role="alert"><h3>' + esc(t(m.code === "not_found" ? "notFoundTitle" : "errTitle")) + "</h3>" +
      '<p>' + esc(m.text) + "</p>" +
      '<button type="button" class="btn-play" data-action="' + escAttr(action || "retry-page") + '" style="height:44px">' + I.play.replace("currentColor", "#0B0E14") + "<span>" + esc(t("retry")) + "</span></button>" +
      '<a class="btn-ghost" href="#/">' + esc(t("backToHome")) + "</a></div></div>";
  }
  function skeletonCards(n) {
    var s = "";
    for (var i = 0; i < (n || 8); i++) s += '<div class="skl skl-card"></div>';
    return s;
  }

  /* ---------------- AppShell：页眉 / 页脚 / 底部导航 ---------------- */
  function navList() {
    return [
      { key: "home", label: t("home"), href: "#/", icon: I.home },
      { key: "movies", label: t("movies"), href: "#/movies", icon: I.film },
      { key: "shows", label: t("shows"), href: "#/shows", icon: I.tv },
      { key: "anime", label: t("anime"), href: "#/anime", icon: I.sparkles },
      { key: "mylist", label: t("mylist"), href: "#/mylist", icon: I.plus }
    ];
  }
  function renderShell() {
    var NAV = navList();
    var pillLinks = NAV.map(function (n) {
      return '<a href="' + n.href + '" data-nav="' + n.key + '">' + (n.key === "home" ? I.home : "") + "<span>" + n.label + "</span></a>";
    }).join("");
    $("#site-header").innerHTML =
      '<div class="wrap header-inner">' +
        '<div class="brand"><button type="button" class="btn-back" data-action="go-back" aria-label="' + escAttr(t("goBack")) + '">' + I.arrowLeft + "</button>" +
        '<a class="brand-logo" href="#/" aria-label="' + escAttr(t("backHome")) + '">NetFilm</a></div>' +
        '<nav class="nav-pill" aria-label="' + escAttr(t("home")) + '">' + pillLinks +
          '<a href="#/search" data-nav="search" aria-label="' + escAttr(t("search")) + '">' + I.search + "</a>" +
          langToggleHTML("lang-toggle pill-lang") +
          '<button type="button" class="icon-btn js-settings" data-action="toggle-settings" aria-label="' + escAttr(t("settings")) + '">' + I.settings + "</button></nav>" +
        '<div class="nav-tools"></div>' +
        '<div class="mobile-top-actions">' + langToggleHTML("lang-toggle mobile-lang") + '<a class="icon-btn" href="#/mylist" aria-label="' + escAttr(t("mylist")) + '">' + I.plus + "</a>" +
          '<button type="button" class="icon-btn js-settings" data-action="toggle-settings" aria-label="' + escAttr(t("settings")) + '">' + I.settings + "</button></div>" +
      "</div>" +
      '<div class="settings-pop hidden" id="settings-pop" role="menu" aria-label="' + escAttr(t("settings")) + '"><h4>' + esc(t("settings")) + '</h4>' +
        '<div class="settings-row"><span>' + esc(t("language")) + '</span>' + langToggleHTML("lang-toggle") + '</div>' +
        '<div class="settings-row" style="margin-top:10px"><span>' + esc(t("reduceMotion")) + '</span><button type="button" class="switch" id="reduce-motion-switch" role="switch" aria-checked="false" data-action="toggle-motion" aria-label="' + escAttr(t("reduceMotion")) + '"></button></div></div>';
    $("#bottom-nav").setAttribute("aria-label", isZh() ? "主导航" : "Primary");
    $("#bottom-nav").innerHTML = '<div class="bn-inner">' + NAV.slice(0, 4).map(function (n) {
      return '<a href="' + n.href + '" data-nav="' + n.key + '">' + n.icon + "<span>" + esc(n.label) + "</span></a>";
    }).join("") + '<a href="#/search" data-nav="search">' + I.search + "<span>" + esc(t("search")) + "</span></a></div>";
    $("#site-footer").innerHTML =
      '<div class="wrap footer-inner"><div class="brand-logo footer-brand">NetFilm</div>' +
      "<p>" + esc(t("footerNote")) + '</p>' +
      '<nav class="footer-links" aria-label="' + escAttr(t("footerAria")) + '"><a href="#/">' + esc(t("home")) + '</a><a href="#/movies">' + esc(t("movies")) + '</a><a href="#/shows">' + esc(t("shows")) + '</a><a href="#/anime">' + esc(t("anime")) + '</a><a href="#/mylist">' + esc(t("mylist")) + '</a><a href="#/search">' + esc(t("search")) + "</a></nav>" +
      "<p>" + esc(t("footerRights")) + "</p></div>";
    applySettings();
  }
  function paintNav(activeKey) {
    $$("[data-nav]").forEach(function (a) { a.classList.toggle("active", a.getAttribute("data-nav") === activeKey); });
  }

  /* ---------------- 路由 ---------------- */
  var currentRoute = { name: "home", params: {} };
  function parseHash() {
    var h = (location.hash || "#/").replace(/^#/, "");
    var qi = h.indexOf("?");
    var path = qi >= 0 ? h.slice(0, qi) : h;
    var query = qi >= 0 ? parseQuery(h.slice(qi + 1)) : {};
    var seg = path.split("/").filter(Boolean);
    return { seg: seg, query: query, path: path };
  }
  function routeInfo() {
    var p = parseHash();
    var seg = p.seg, q = p.query;
    if (seg.length === 0) return { name: "home", nav: "home", params: q };
    if (seg[0] === "movie" && seg[1]) return { name: "detail", nav: "movies", params: { media_type: "movie", id: seg[1] } };
    if (seg[0] === "tv" && seg[1]) return { name: "detail", nav: "shows", params: { media_type: "tv", id: seg[1] } };
    if (seg[0] === "movies") return { name: "discover", nav: "movies", preset: { media_type: "movie" }, params: q };
    if (seg[0] === "shows") return { name: "discover", nav: "shows", preset: { media_type: "tv" }, params: q };
    if (seg[0] === "anime") return { name: "discover", nav: "anime", preset: { media_type: "tv", genre: "16" }, params: q };
    if (seg[0] === "discover") return { name: "discover", nav: (q.media_type === "tv" ? "shows" : "movies"), preset: {}, params: q };
    if (seg[0] === "search") return { name: "search", nav: "search", params: q };
    if (seg[0] === "mylist") return { name: "mylist", nav: "mylist", params: q };
    if (seg[0] === "collection" && seg[1]) return { name: "collection", nav: "home", params: { id: seg[1] } };
    return { name: "notfound", nav: "home", params: q };
  }

  var renderVersion = 0;
  var heroTimer = null;
  function stopHero() { if (heroTimer) { clearInterval(heroTimer); heroTimer = null; } }

  function render() {
    renderVersion++;
    stopHero();
    destroyHeroPreview();
    if (previewObserver) previewObserver.disconnect();
    previewHero = null; previewVisible = false;
    closePlayer(true);
    var r = routeInfo();
    currentRoute = r;
    document.body.classList.toggle("route-detail", r.name === "detail");
    paintNav(r.nav);
    window.scrollTo(0, 0);
    var view = $("#view");
    if (r.name === "home") renderHome(view);
    else if (r.name === "discover") renderDiscover(view, r);
    else if (r.name === "search") renderSearch(view, r.params.q || "");
    else if (r.name === "detail") renderDetail(view, r.params.media_type, r.params.id);
    else if (r.name === "mylist") renderMyList(view);
    else if (r.name === "collection") renderCollection(view, r.params.id);
    else view.innerHTML = '<div class="wrap page-pad">' + emptyState(I.alertCircle, t("notFoundTitle"), t("notFoundPage"), '<a class="btn-ghost" href="#/">' + esc(t("backToHome")) + "</a>") + "</div>";
  }

  /* ---------------- 首页 ---------------- */
  var PROVIDER_STYLE = {
    8: { bg: "#141414", fg: "#E50914", mark: "N" },
    9: { bg: "#00A8E1", fg: "#FFFFFF", mark: "prime" },
    337: { bg: "#123B7A", fg: "#FFFFFF", mark: "Disney+" },
    15: { bg: "#1CE783", fg: "#000000", mark: "hulu" },
    1899: { bg: "#002BE7", fg: "#FFFFFF", mark: "max" },
    384: { bg: "#000000", fg: "#FFFFFF", mark: "Apple TV+" },
    350: { bg: "#0064FF", fg: "#FFFFFF", mark: "P+" },
    386: { bg: "#000000", fg: "#FFFFFF", mark: "peacock" },
    531: { bg: "#F47521", fg: "#FFFFFF", mark: "CR" },
    408: { bg: "#000000", fg: "#FFFFFF", mark: "STARZ" },
    417: { bg: "#0A2E4F", fg: "#7DD3FC", mark: "amc+" }
  };
  var RAIL_SEEALL = {
    "trending": "#/discover?media_type=all&sort_by=popularity.desc",
    "top-rated": "#/discover?media_type=movie&sort_by=vote_average.desc",
    "action": "#/discover?media_type=all&genre=28",
    "animation": "#/discover?media_type=all&genre=16",
    "tv": "#/shows"
  };

  function skeletonHomeHTML() {
    return '<div class="skl skl-hero"></div><div class="wrap">' +
      '<div class="skl-bar" style="margin:36px 0 16px"></div><div class="skl-row">' + skeletonCards(5) + "</div>" +
      '<div class="skl-bar" style="margin:32px 0 16px"></div><div class="skl-row">' + skeletonCards(5) + "</div></div>";
  }

  function heroHTML(items) {
    var slides = items.map(function (it, i) {
      var bg = backdropUrl(it, "w1280");
      var dots = items.map(function (_, di) {
        return '<button type="button" class="hero-dot' + (di === i ? " active" : "") + '" data-action="hero-dot" data-index="' + di + '" aria-label="' + escAttr(t("goSlide", { n: di + 1 })) + '"></button>';
      }).join("");
      return '<div class="hero-slide' + (i === 0 ? " active" : "") + '" data-index="' + i + '">' +
        (bg ? '<img class="hero-bg" src="' + bg + '" alt=""' + (i === 0 ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"') + ">" : "") +
        '<div class="hero-preview" data-preview-host aria-hidden="true"></div>' +
        '<div class="hero-fade-l"></div><div class="hero-fade-b"></div>' +
        '<div class="hero-content"><div class="wrap"><div class="hero-inner">' +
          '<h1 class="hero-title-fallback">' + esc(it.title) + "</h1>" +
          '<div class="hero-meta">' + I.star + "<span>" + voteText(it) + "</span>" + (yearText(it) ? '<span aria-hidden="true">•</span><span>' + esc(yearText(it)) + "</span>" : "") + '<span aria-hidden="true">•</span><span>' + esc(it.media_type === "movie" ? t("movieBadge") : t("tvBadge")) + "</span></div>" +
          '<p class="hero-overview">' + esc(it.overview || "") + "</p>" +
          '<div class="hero-actions">' + (it.media_type === "tv" ? '<a class="btn-play" href="' + detailHash(it) + '">' + I.play + "<span>" + esc(t("play")) + "</span></a>" : playBtnHTML(it)) + saveBtnHTML(it) +
            '<a class="btn-round" href="' + detailHash(it) + '" aria-label="' + escAttr(t("moreDetails", { t: it.title })) + '">' + I.info + "</a></div>" +
          '<div class="hero-dots">' + dots + "</div>" +
        "</div></div></div></div>";
    }).join("");
    return '<section class="hero" id="hero" aria-label="' + escAttr(t("featured")) + '">' + slides +
      '<button type="button" class="hero-sound-btn hidden" data-action="preview-sound" data-sound="off" aria-pressed="false" aria-label="' + escAttr(t("soundOn")) + '">' + I.volumeX + "</button></section>";
  }

  function providerRowHTML(providers) {
    if (!providers || !providers.length) return "";
    var tiles = providers.map(function (p) {
      // Labels must follow the backend's provider metadata, not mock-era IDs.
      var nameStyles = {
        "netflix": PROVIDER_STYLE[8], "amazon prime video": PROVIDER_STYLE[9], "prime video": PROVIDER_STYLE[9],
        "disney+": PROVIDER_STYLE[337], "hulu": PROVIDER_STYLE[15], "max": PROVIDER_STYLE[1899],
        "apple tv+": PROVIDER_STYLE[384], "paramount+": PROVIDER_STYLE[350], "peacock": PROVIDER_STYLE[386],
        "crunchyroll": PROVIDER_STYLE[531], "starz": PROVIDER_STYLE[408], "amc+": PROVIDER_STYLE[417]
      };
      var st = nameStyles[(p.name || "").toLowerCase()] || { bg: "#141926", fg: "#F5F7FA", mark: p.name || "?" };
      var fs = st.mark.length <= 2 ? 24 : (st.mark.length <= 6 ? 15 : 12);
      return '<a class="provider-tile" href="#/discover?media_type=movie&provider=' + p.id + '" style="background:' + st.bg + '" aria-label="' + escAttr(t("browseTitles", { name: p.name })) + '"><span class="p-name" style="color:' + st.fg + ";font-size:" + fs + 'px">' + esc(st.mark) + "</span></a>";
    }).join("");
    return '<section class="section wrap" aria-label="' + escAttr(t("browseProvider")) + '"><div class="section-head"><h2 class="section-title">' + esc(t("browseProvider")) + '</h2></div><div class="provider-scroll">' + tiles + "</div></section>";
  }

  function top10HTML(items) {
    if (!items || !items.length) return "";
    var cards = items.slice(0, 10).map(function (it, i) {
      var src = J.imgUrl(it.backdrop_path, "w780") || posterUrl(it);
      var img = src ? '<img class="card-img" src="' + src + '" alt="" loading="lazy" decoding="async">' : "";
      return '<div class="top10-item"><span class="top10-num" aria-hidden="true">' + (i + 1) + "</span>" +
        '<a class="media-card top10-card" href="' + detailHash(it) + '" aria-label="' + escAttr(it.title + " (" + it.year + ")") + '">' +
        thumbFallback(it) + img + '<span class="card-grad"></span>' +
        '<span class="card-play" aria-hidden="true"><span>' + I.play + "</span></span>" +
        '<span class="card-meta"><span class="card-sub">' + (yearText(it) ? "<span>" + esc(yearText(it)) + '</span><span aria-hidden="true">•</span>' : "") + I.star + "<span>" + voteText(it) + "</span></span></span></a></div>";
    }).join("");
    return '<section class="section wrap" aria-label="' + escAttr(t("top10Aria")) + '"><div class="section-head"><h2 class="section-title">' + esc(t("top10")) + '</h2></div><div class="top10-scroll">' + cards + "</div></section>";
  }

  function collectionsHTML(collections) {
    if (!collections || !collections.length) return "";
    var pills = collections.map(function (c) {
      var count = c.item_count != null && Number(c.item_count) > 0 ? c.item_count : "";
      return '<a class="collection-pill" href="#/collection/' + c.id + '"><span>' + esc(c.title || c.name || "") + '</span>' + (count !== "" ? '<span class="c-count">' + count + "</span>" : "") + "</a>";
    }).join("");
    return '<section class="section wrap" aria-label="' + escAttr(t("collections")) + '"><div class="section-head"><h2 class="section-title">' + esc(t("collections")) + '</h2></div><div class="pill-row">' + pills + "</div></section>";
  }

  function historyRailHTML() {
    var h = getHistory().filter(function (e) { return e && e.item; });
    if (!h.length) return "";
    var cards = h.map(function (e) {
      var badge = e.season ? t("seasonOpt",{n:e.season}) + " " + t("episodeOpt",{n:e.episode}) : t("continueBadge");
      return mediaCard(e.item, { badge: badge });
    }).join("");
    return '<section class="section wrap" aria-label="' + escAttr(t("continueWatching")) + '"><div class="section-head"><h2 class="section-title">' + esc(t("continueWatching")) + '</h2></div><div class="rail-wrap"><div class="rail-scroll" id="rail-history" tabindex="0" aria-label="' + escAttr(t("continueList")) + '">' + cards + '</div><button type="button" class="rail-next" data-action="scroll-rail" data-target="rail-history" aria-label="' + escAttr(t("scrollRight")) + '">' + I.chevRight + "</button></div></section>";
  }

  function renderHome(view) {
    view.innerHTML = skeletonHomeHTML();
    var version = renderVersion;
    Api.getHome().then(function (data) {
      if (version !== renderVersion) return;
      J.PROVIDERS = data.providers;
      var heroItems = Array.isArray(data.hero) ? data.hero : (data.hero ? [data.hero] : []);
      heroItemsCache = heroItems;
      registerItems(heroItems); registerItems(data.top10);
      (data.rails || []).forEach(function (r) { registerItems(r.items); });
      var html = "";
      if (heroItems.length) html += heroHTML(heroItems);
      else html += '<div class="wrap page-pad">' + emptyState(I.film, t("noFeaturedT"), t("noFeatured"), "") + "</div>";
      html += '<div class="wrap" style="margin-top:-8px">';
      html += providerRowHTML(data.providers);
      html += top10HTML(data.top10);
      html += collectionsHTML(data.collections);
      html += "</div>";
      html += historyRailHTML();
      (data.rails || []).forEach(function (r) {
        html += railHTML(r.id, railTitle(r.id, r.title), r.items, { seeAll: RAIL_SEEALL[r.id] || "#/movies" });
      });
      view.innerHTML = html;
      enhanceImages(view);
      startHeroAutoplay();
    }).catch(function (err) {
      if (version !== renderVersion) return;
      view.innerHTML = '<div class="page-pad">' + errorPanelHTML(err, "retry-home") + "</div>";
    });
  }

  function setHeroSlide(idx) {
    var slides = $$(".hero-slide");
    if (!slides.length) return;
    idx = ((idx % slides.length) + slides.length) % slides.length;
    if (currentHeroIndex() !== idx) {
      var back = previewBack;
      if (back && back.idx === idx && back.el && back.el.isConnected) {
        previewBack = null;
        clearInterval(back.handshake); back.handshake = null;
        if (back.listener) { window.removeEventListener('message', back.listener); back.listener = null; }
        destroyFrontPreview();
        promoteBackPreview(idx, back);
      } else {
        destroyHeroPreview();
      }
    }
    slides.forEach(function (s, i) { s.classList.toggle("active", i === idx); });
    $$(".hero-dot").forEach(function (d) {
      var slide = d.closest(".hero-slide");
      var si = slide ? Number(slide.getAttribute("data-index")) : -1;
      d.classList.toggle("active", si === idx && Number(d.getAttribute("data-index")) === idx);
    });
    scheduleHeroPreview();
  }
  function currentHeroIndex() {
    var s = $(".hero-slide.active");
    return s ? Number(s.getAttribute("data-index")) : 0;
  }
  /* Hero 预览：当前片 front iframe/video 播放，下一条 YouTube 预告提前在 back iframe
     低优先级预加载（autoplay=0、mute=1，只预一条）；切页交换角色；离开即双销毁。
     单候选约 5 秒未起播/报错则换同一片下一候选，耗尽回退海报。 */
  var previewCtx = null, previewDelay = null, previewObserver = null, previewBack = null;
  var previewFailed = Object.create(null), previewUserMuted = false, previewSoundOn = false, previewHasInteracted = false;
  try {
    var failedItems = JSON.parse(sessionStorage.getItem('jtgflix-preview-failed') || '[]');
    if (Array.isArray(failedItems)) failedItems.forEach(function (k) { if (typeof k === 'string') previewFailed[k] = true; });
    previewUserMuted = sessionStorage.getItem('jtgflix-preview-muted') === '1';
  } catch (e) {}
  var heroItemsCache = [], previewHero = null, previewVisible = false;
  function previewKeyOf(it) { return it.media_type + ':' + it.id; }
  function heroCandidates(item) {
    if (!item) return [];
    if (Array.isArray(item.trailerCandidates) && item.trailerCandidates.length) return item.trailerCandidates;
    return item.trailer ? [item.trailer] : [];
  }
  function slideEl(idx) { return $$('.hero-slide')[idx] || null; }
  function previewEligible() {
    return currentRoute.name === 'home' && !document.hidden && previewVisible && !playerCtx && !!previewHero && previewHero.isConnected;
  }
  function paintPreviewSoundBtn() {
    var btn = $('.hero-sound-btn');
    if (!btn) return;
    var active = !!(previewCtx && previewCtx.ready);
    var muted = !active || previewCtx.muted;
    btn.classList.toggle('hidden', !active);
    btn.setAttribute('data-sound', muted ? 'off' : 'on');
    btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
    btn.setAttribute('aria-label', muted ? t('soundOn') : t('soundOff'));
    btn.innerHTML = muted ? I.volumeX : I.volume2;
  }
  function teardownPreviewEl(ctx) {
    if (!ctx || !ctx.el) return;
    var el = ctx.el; ctx.el = null;
    if (el.tagName === 'VIDEO') {
      try { el.pause(); } catch (e) {}
      el.removeAttribute('src'); try { el.load(); } catch (e) {}
    } else {
      try { el.src = 'about:blank'; } catch (e) {}
    }
    el.remove();
  }
  function destroyFrontPreview() {
    var ctx = previewCtx; previewCtx = null;
    if (!ctx) return;
    clearTimeout(ctx.timeout); clearTimeout(ctx.fallback); clearTimeout(ctx.fadeTimer); clearInterval(ctx.handshake);
    if (ctx.listener) window.removeEventListener('message', ctx.listener);
    teardownPreviewEl(ctx);
    if (ctx.host) ctx.host.classList.remove('is-playing');
  }
  function destroyBackPreview() {
    var back = previewBack; previewBack = null;
    if (!back) return;
    clearInterval(back.handshake);
    if (back.listener) window.removeEventListener('message', back.listener);
    if (back.el) {
      try { back.el.src = 'about:blank'; } catch (e) {}
      back.el.remove();
    }
  }
  function destroyHeroPreview() {
    clearTimeout(previewDelay); previewDelay = null;
    destroyFrontPreview();
    destroyBackPreview();
    paintPreviewSoundBtn();
  }
  function markPreviewFailed(key) {
    previewFailed[key] = true;
    try { sessionStorage.setItem('jtgflix-preview-failed', JSON.stringify(Object.keys(previewFailed))); } catch (e) {}
  }
  function failCandidate(ctx) {
    if (previewCtx !== ctx || ctx.failing) return;
    ctx.failing = true;
    clearTimeout(ctx.timeout); clearTimeout(ctx.fallback); clearInterval(ctx.handshake); ctx.handshake = null;
    if (ctx.listener) { window.removeEventListener('message', ctx.listener); ctx.listener = null; }
    if (ctx.el && ctx.el.tagName === 'VIDEO') { try { ctx.el.muted = true; ctx.el.pause(); } catch (e) {} }
    else if (ctx.trailer && ctx.trailer.kind === 'youtube') { youtubeCommand(ctx, 'mute'); youtubeCommand(ctx, 'pauseVideo'); }
    else if (ctx.trailer && ctx.trailer.kind === 'vimeo') { vimeoCommand(ctx, 'setVolume', 0); vimeoCommand(ctx, 'pause'); }
    teardownPreviewEl(ctx);
    ctx.ready = false;
    if (ctx.host) ctx.host.classList.remove('is-playing');
    ctx.candIdx++;
    ctx.failing = false;
    if (ctx.candIdx < ctx.candidates.length) {
      paintPreviewSoundBtn();
      startCandidate(ctx);
    } else {
      markPreviewFailed(ctx.key);
      previewCtx = null;
      paintPreviewSoundBtn();
    }
  }
  function scheduleHeroPreview() {
    clearTimeout(previewDelay); previewDelay = null;
    if (!previewEligible() || previewCtx) return;
    var idx = currentHeroIndex(), item = heroItemsCache[idx];
    if (!item || !heroCandidates(item).length || previewFailed[previewKeyOf(item)]) return;
    previewDelay = setTimeout(function () {
      previewDelay = null;
      if (previewEligible() && currentHeroIndex() === idx) startHeroPreview(item, idx);
    }, 800);
  }
  function youtubeCommand(ctx, func, args) {
    if (!ctx.el || !ctx.el.contentWindow) return false;
    try { ctx.el.contentWindow.postMessage(JSON.stringify({event:'command',func:func,args:args || []}), 'https://www.youtube-nocookie.com'); return true; }
    catch (e) { return false; }
  }
  function vimeoCommand(ctx, method, value) {
    try { ctx.el.contentWindow.postMessage(JSON.stringify({method:method, value:value}), 'https://player.vimeo.com'); return true; }
    catch (e) { return false; }
  }
  function startYoutubeHandshake(ctx) {
    clearInterval(ctx.handshake);
    ctx.apiReady = false;
    ctx.handshake = setInterval(function () {
      if (previewCtx !== ctx) return;
      try { ctx.el.contentWindow.postMessage(JSON.stringify({event:'listening',id:'jtg-hero'}), 'https://www.youtube-nocookie.com'); } catch (e) {}
    }, 250);
  }
  /* YouTube 拼装：优先后端 embed_url（trailer.url 已归一化为 nocookie embed 地址）；
     start 已有则保留后端值，没有才加 start=12 跳片头。autoplay 可选（back 预加载为 0）。 */
  function youtubeSrcForTrailer(tr, muted, autoplay) {
    var u = new URL(tr.url);
    var existingStart = null;
    try { existingStart = u.searchParams.get('start'); } catch (e) {}
    u.search = '';
    var params = {autoplay: autoplay === false ? '0' : '1', mute: muted ? '1' : '0', controls:'0', playsinline:'1', loop:'1', playlist:tr.key, enablejsapi:'1', origin:location.origin, rel:'0', start: existingStart || '12'};
    Object.keys(params).forEach(function (k) { u.searchParams.set(k, params[k]); });
    return u.href;
  }
  function youtubeSrc(ctx, muted) { return youtubeSrcForTrailer(ctx.trailer, muted, true); }
  function createYouTubeIframe() {
    var iframe = document.createElement('iframe');
    iframe.className = 'hero-preview-media hero-preview-iframe'; iframe.title = t('trailerLabel');
    iframe.tabIndex = -1; iframe.setAttribute('aria-hidden','true');
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    return iframe;
  }
  function downgradeYouTube(ctx) {
    if (previewCtx !== ctx || ctx.muted || ctx.downgraded) return;
    ctx.downgraded = true; ctx.muted = true; ctx.ready = false;
    ctx.host.classList.remove('is-playing');
    ctx.el.src = youtubeSrc(ctx, true);
    startYoutubeHandshake(ctx);
    paintPreviewSoundBtn();
  }
  function attachFrontYouTube(ctx, iframe) {
    ctx.listener = function (ev) {
      if (previewCtx !== ctx || ev.source !== iframe.contentWindow || ev.origin !== 'https://www.youtube-nocookie.com') return;
      var d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch (e) { return; }
      if (!d) return;
      if (d.event === 'onReady') {
        clearInterval(ctx.handshake); ctx.handshake = null;
        ctx.apiReady = true;
        youtubeCommand(ctx, 'addEventListener', ['onStateChange']);
        youtubeCommand(ctx, 'addEventListener', ['onError']);
        youtubeCommand(ctx, 'addEventListener', ['onAutoplayBlocked']);
        if (!ctx.muted || (previewHasInteracted && !previewUserMuted)) { youtubeCommand(ctx, 'unMute'); youtubeCommand(ctx, 'setVolume', [100]); if (!previewUserMuted) ctx.muted = false; }
        youtubeCommand(ctx, 'playVideo');
      }
      if (d.event === 'onError') { failCandidate(ctx); return; }
      if (d.event === 'onAutoplayBlocked') { downgradeYouTube(ctx); return; }
      var state = d.event === 'onStateChange' ? d.info : d.info && d.info.playerState;
      if (state === 1) ctx.onReady();
      if (d.info && typeof d.info.muted === 'boolean') {
        ctx.muted = d.info.muted;
        if (!d.info.muted && !previewUserMuted) previewSoundOn = true;
        paintPreviewSoundBtn();
      }
    };
    window.addEventListener('message', ctx.listener);
    iframe.addEventListener('error', function () { failCandidate(ctx); });
  }
  function armCandidateTimeout(ctx) {
    clearTimeout(ctx.timeout);
    ctx.timeout = setTimeout(function () { if (previewCtx === ctx && !ctx.ready) failCandidate(ctx); }, 5000);
  }
  function startCandidate(ctx) {
    var tr = ctx.candidates[ctx.candIdx];
    ctx.trailer = tr; ctx.ready = false; ctx.downgraded = false; ctx.apiReady = false;
    ctx.muted = previewUserMuted ? true : ((previewSoundOn || previewHasInteracted) ? false : ctx.muted);
    ctx.host.classList.remove('is-playing');
    armCandidateTimeout(ctx);
    function ready() {
      if (previewCtx !== ctx || !previewEligible()) return;
      ctx.ready = true; clearTimeout(ctx.timeout); clearTimeout(ctx.fallback);
      if (!ctx.muted && !previewUserMuted) previewSoundOn = true;
      ctx.host.classList.add('is-playing'); paintPreviewSoundBtn();
      /* 就绪前已交互且未被用户主动关声：自动开声（意图跨条/跨候选保持） */
      if (ctx.muted && previewHasInteracted && !previewUserMuted) tryUnmutePreview();
      scheduleBackPreload();
    }
    ctx.onReady = ready;
    if (tr.kind === 'youtube' && tr.key && tr.url) {
      var iframe = createYouTubeIframe();
      ctx.el = iframe;
      attachFrontYouTube(ctx, iframe);
      ctx.host.appendChild(iframe); iframe.src = youtubeSrc(ctx, ctx.muted);
      startYoutubeHandshake(ctx);
      ctx.fallback = setTimeout(function () { if (previewCtx === ctx && !ctx.ready) downgradeYouTube(ctx); }, 2200);
      return;
    }
    if (tr.kind === 'vimeo' && tr.key) {
      var vf = document.createElement('iframe'); ctx.el = vf;
      vf.className = 'hero-preview-media hero-preview-iframe'; vf.title = t('trailerLabel');
      vf.tabIndex = -1; vf.setAttribute('aria-hidden','true');
      vf.allow = 'autoplay; encrypted-media; picture-in-picture';
      function vimeoSrc(muted) {
        return 'https://player.vimeo.com/video/' + encodeURIComponent(tr.key) + '?autoplay=1&muted=' + (muted ? '1' : '0') + '&loop=1&controls=0&playsinline=1';
      }
      ctx.listener = function (ev) {
        if (previewCtx !== ctx || ev.source !== vf.contentWindow || ev.origin !== 'https://player.vimeo.com') return;
        var d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch (e) { return; }
        if (d && d.event === 'play') ready();
        if (d && d.event === 'error') failCandidate(ctx);
      };
      window.addEventListener('message', ctx.listener);
      vf.addEventListener('load', function () {
        if (previewCtx !== ctx) return;
        vimeoCommand(ctx, 'addEventListener', 'play'); vimeoCommand(ctx, 'addEventListener', 'error');
      });
      vf.addEventListener('error', function () { failCandidate(ctx); });
      ctx.host.appendChild(vf); vf.src = vimeoSrc(ctx.muted);
      ctx.fallback = setTimeout(function () {
        if (previewCtx === ctx && !ctx.ready && !ctx.muted) {
          ctx.muted = true; ctx.downgraded = true; vf.src = vimeoSrc(true);
        }
      }, 2200);
      return;
    }
    if (tr.kind === 'file' && tr.url) {
      var video = document.createElement('video'); ctx.el = video;
      video.className = 'hero-preview-media'; video.tabIndex = -1;
      video.setAttribute('aria-hidden','true'); video.setAttribute('playsinline','');
      video.playsInline = true; video.loop = true; video.preload = 'none';
      video.muted = ctx.muted; video.autoplay = true;
      video.addEventListener('playing', ready);
      video.addEventListener('error', function () { failCandidate(ctx); });
      ctx.host.appendChild(video); video.src = tr.url;
      var p = video.play();
      if (p && p.catch) p.catch(function () {
        if (previewCtx !== ctx) return;
        if (ctx.muted) { failCandidate(ctx); return; }
        ctx.muted = true; ctx.downgraded = true; video.muted = true;
        var retry = video.play();
        if (retry && retry.catch) retry.catch(function () { failCandidate(ctx); });
      });
      return;
    }
    failCandidate(ctx);
  }
  function startHeroPreview(item, idx) {
    if (!previewEligible() || previewCtx || currentHeroIndex() !== idx) return;
    var slide = slideEl(idx), host = slide && slide.querySelector('.hero-preview');
    if (!host) return;
    var candidates = heroCandidates(item);
    if (!candidates.length) return;
    var ctx = previewCtx = {key:previewKeyOf(item), candidates:candidates, candIdx:0, trailer:candidates[0], host:host, el:null, muted:previewUserMuted ? true : false, downgraded:false, ready:false, apiReady:false};
    startCandidate(ctx);
  }
  /* back 预加载：只预下一条的第一候选（YouTube），autoplay=0、mute=1，不出声不画面；
     失败静默销毁，不影响当前播放。最多保留 front+back 两个 iframe。 */
  function scheduleBackPreload() {
    if (previewBack || !previewCtx || !previewCtx.ready || !previewEligible()) return;
    var items = heroItemsCache;
    if (!items || items.length < 2) return;
    var nextIdx = (currentHeroIndex() + 1) % items.length;
    var item = items[nextIdx];
    if (!item || previewFailed[previewKeyOf(item)]) return;
    var cand = heroCandidates(item)[0];
    if (!cand || cand.kind !== 'youtube' || !cand.key || !cand.url) return;
    var slide = slideEl(nextIdx), host = slide && slide.querySelector('.hero-preview');
    if (!host) return;
    var iframe = createYouTubeIframe();
    iframe.classList.add('hero-preview-back');
    var back = previewBack = {idx:nextIdx, trailer:cand, el:iframe, listener:null, handshake:null, apiReady:false, ready:false};
    back.listener = function (ev) {
      if (previewBack !== back || ev.source !== iframe.contentWindow || ev.origin !== 'https://www.youtube-nocookie.com') return;
      var d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch (e) { return; }
      if (!d) return;
      if (d.event === 'onReady') {
        clearInterval(back.handshake); back.handshake = null;
        back.apiReady = true;
        try { iframe.contentWindow.postMessage(JSON.stringify({event:'command',func:'addEventListener',args:['onStateChange']}), 'https://www.youtube-nocookie.com'); } catch (e) {}
        try { iframe.contentWindow.postMessage(JSON.stringify({event:'command',func:'addEventListener',args:['onError']}), 'https://www.youtube-nocookie.com'); } catch (e) {}
      }
      if (d.event === 'onError') destroyBackPreview();
      if (d.event === 'onStateChange' && d.info === 1) back.ready = true;
    };
    window.addEventListener('message', back.listener);
    iframe.addEventListener('error', function () { if (previewBack === back) destroyBackPreview(); });
    host.appendChild(iframe);
    iframe.src = youtubeSrcForTrailer(cand, true, false);
    back.handshake = setInterval(function () {
      if (previewBack !== back) return;
      try { iframe.contentWindow.postMessage(JSON.stringify({event:'listening',id:'jtg-hero-back'}), 'https://www.youtube-nocookie.com'); } catch (e) {}
    }, 250);
  }
  function promoteBackPreview(idx, back) {
    var item = heroItemsCache[idx];
    var slide = slideEl(idx), host = slide && slide.querySelector('.hero-preview');
    if (!item || !host || !back.el) { destroyHeroPreview(); return; }
    var candidates = heroCandidates(item);
    var candIdx = 0;
    candidates.forEach(function (c, i) { if (c.key && back.trailer.key && c.key === back.trailer.key) candIdx = i; });
    var iframe = back.el;
    iframe.classList.remove('hero-preview-back');
    var ctx = previewCtx = {key:previewKeyOf(item), candidates:candidates, candIdx:candIdx, trailer:candidates[candIdx], host:host, el:iframe, muted:previewUserMuted ? true : false, downgraded:false, ready:false, apiReady:!!back.apiReady};
    ctx.onReady = function () {
      if (previewCtx !== ctx || !previewEligible()) return;
      ctx.ready = true; clearTimeout(ctx.timeout); clearTimeout(ctx.fallback);
      if (!ctx.muted && !previewUserMuted) previewSoundOn = true;
      ctx.host.classList.add('is-playing'); paintPreviewSoundBtn();
      if (ctx.muted && previewHasInteracted && !previewUserMuted) tryUnmutePreview();
      scheduleBackPreload();
    };
    host.appendChild(iframe);
    attachFrontYouTube(ctx, iframe);
    armCandidateTimeout(ctx);
    /* 切页提升：无论 back 是否已就绪，都按当前声音策略重设 front 地址
       （带声优先 mute=0、start=12），已预加载文档由浏览器缓存复用。 */
    iframe.src = youtubeSrc(ctx, ctx.muted);
    startYoutubeHandshake(ctx);
    ctx.fallback = setTimeout(function () { if (previewCtx === ctx && !ctx.ready) downgradeYouTube(ctx); }, 2200);
  }
  function tryUnmutePreview() {
    var ctx = previewCtx;
    if (!ctx || !ctx.ready || previewUserMuted) return;
    if (!ctx.muted) { previewSoundOn = true; return; }
    if (ctx.trailer.kind === 'file') {
      ctx.el.muted = false;
      var p = ctx.el.play();
      if (p && p.then) p.then(function () { if (previewCtx === ctx) { ctx.muted = false; previewSoundOn = true; paintPreviewSoundBtn(); } }).catch(function () { if (previewCtx === ctx) { ctx.el.muted = true; ctx.muted = true; paintPreviewSoundBtn(); } });
    } else if (ctx.trailer.kind === 'youtube') {
      if (ctx.apiReady && youtubeCommand(ctx, 'unMute')) {
        youtubeCommand(ctx, 'setVolume', [100]); youtubeCommand(ctx, 'playVideo');
        ctx.muted = false; previewSoundOn = true; paintPreviewSoundBtn();
      } else {
        ctx.ready = false; ctx.muted = false; ctx.host.classList.remove('is-playing');
        ctx.el.src = youtubeSrc(ctx, false); startYoutubeHandshake(ctx); paintPreviewSoundBtn();
        armCandidateTimeout(ctx);
      }
    } else if (ctx.trailer.kind === 'vimeo') {
      if (vimeoCommand(ctx, 'setVolume', 1)) { ctx.muted = false; previewSoundOn = true; paintPreviewSoundBtn(); }
    }
  }
  function togglePreviewSound() {
    var ctx = previewCtx;
    if (!ctx || !ctx.ready) return;
    if (ctx.muted) {
      previewUserMuted = false; previewSoundOn = true;
      try { sessionStorage.removeItem('jtgflix-preview-muted'); } catch (e) {}
      tryUnmutePreview(); return;
    }
    previewUserMuted = true; previewSoundOn = false; ctx.muted = true;
    try { sessionStorage.setItem('jtgflix-preview-muted', '1'); } catch (e) {}
    if (ctx.trailer.kind === 'file') ctx.el.muted = true;
    else if (ctx.trailer.kind === 'youtube') youtubeCommand(ctx, 'mute');
    else if (ctx.trailer.kind === 'vimeo') vimeoCommand(ctx, 'setVolume', 0);
    paintPreviewSoundBtn();
  }
  function observeHeroPreview(hero) {
    if (previewObserver) previewObserver.disconnect();
    previewHero = hero; previewVisible = false;
    if (!hero) return;
    if ('IntersectionObserver' in window) {
      previewObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.target !== previewHero) return;
          previewVisible = entry.isIntersecting;
          if (!previewVisible) destroyHeroPreview(); else scheduleHeroPreview();
        });
      }, {threshold:0});
      previewObserver.observe(hero);
    } else { previewVisible = true; scheduleHeroPreview(); }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) destroyHeroPreview(); else scheduleHeroPreview();
  });
  /* 任意交互开声：一次性绑定（passive），点声音开关/播放钮本身除外；
     发生时先记已交互意图（previewHasInteracted），播放器未就绪时保留意图，
     ready 时自动开声；用户主动关声（previewUserMuted）后不再自动强制开声。 */
  (function bindPreviewInteractOnce() {
    var handler = function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-action="preview-sound"], [data-action="play"], .btn-play')) return;
      previewHasInteracted = true;
      tryUnmutePreview();
    };
    document.addEventListener('pointerdown', handler, {passive:true, capture:true});
    document.addEventListener('touchstart', handler, {passive:true, capture:true});
    document.addEventListener('keydown', handler, true);
  })();
  window.addEventListener('pagehide', destroyHeroPreview);
  function startHeroAutoplay() {
    stopHero();
    var hero = $("#hero");
    if (!hero) return;
    if (hero !== previewHero) observeHeroPreview(hero);
    if (!prefersReduced() && $$(".hero-slide").length >= 2) {
      heroTimer = setInterval(function () { setHeroSlide(currentHeroIndex() + 1); }, 6000);
    }
    if (!hero.dataset.rotationBound) {
      hero.dataset.rotationBound = "1";
      function pause() { stopHero(); }
      function resume() {
        if (!heroTimer && !prefersReduced() && $$(".hero-slide").length >= 2)
          heroTimer = setInterval(function () { setHeroSlide(currentHeroIndex() + 1); }, 6000);
      }
      hero.addEventListener("mouseenter", pause);
      hero.addEventListener("mouseleave", resume);
      hero.addEventListener("focusin", pause);
      hero.addEventListener("focusout", resume);
      hero.addEventListener("touchstart", pause, { passive: true });
      hero.addEventListener("touchend", resume, { passive: true });
    }
    scheduleHeroPreview();
  }

  /* ---------------- 筛选页（Movies / Shows / Anime / Discover） ---------------- */
  var discState = { params: {}, page: 1, totalPages: 1, preset: {}, title: "" };
  var discRequestId = 0, discLoading = false;
  var YEARS = [];
  for (var y = 2026; y >= 1995; y--) YEARS.push(y);
  function countriesList() { return ["US","GB","JP","KR","FR","DE","IN","CN","CA","AU"].map(function (c) { return [c, t("c_" + c)]; }); }
  function sortsList() { return [["popularity.desc", t("sort_popularity")], ["vote_average.desc", t("sort_vote")], ["release_date.desc", t("sort_newest")], ["release_date.asc", t("sort_oldest")], ["title.asc", t("sort_name")]]; }
  var COUNTRIES = [["US", "United States"], ["GB", "United Kingdom"], ["JP", "Japan"], ["KR", "South Korea"], ["FR", "France"], ["DE", "Germany"], ["IN", "India"], ["CN", "China"], ["CA", "Canada"], ["AU", "Australia"]];

  function selectHTML(name, label, options, value) {
    var opts = options.map(function (o) {
      return '<option value="' + escAttr(o[0]) + '"' + (String(value) === String(o[0]) ? " selected" : "") + ">" + esc(o[1]) + "</option>";
    }).join("");
    return '<div class="select-wrap"><label class="sr-only" for="flt-' + name + '">' + label + "</label>" +
      '<select id="flt-' + name + '" data-filter="' + name + '">' + opts + "</select>" +
      '<span class="chev">' + I.chevDown + "</span></div>";
  }
  function filterBarHTML(p) {
    var genreOpts = [["", t("allGenres")]].concat(Object.keys(J.GENRES).map(function (g) { return [g, J.genreNameOf ? J.genreNameOf(g) : J.GENRES[g]]; }));
    var yearOpts = [["", t("allYears")]].concat(YEARS.map(function (yy) { return [String(yy), String(yy)]; }));
    var providerOpts = [["", t("allProviders")]].concat((J.PROVIDERS || []).map(function (pr) { return [String(pr.id), pr.name]; }));
    var countryOpts = [["", t("allCountries")]].concat(countriesList());
    return '<div class="filter-bar" role="group" aria-label="' + escAttr(t("filters")) + '">' +
      selectHTML("genre", t("genre"), genreOpts, p.genre || "") +
      selectHTML("year", t("year"), yearOpts, p.year || "") +
      selectHTML("sort_by", t("sort"), sortsList(), p.sort_by || "popularity.desc") +
      selectHTML("provider", t("provider"), providerOpts, p.provider || "") +
      selectHTML("origin_country", t("country"), countryOpts, p.origin_country || "") +
      "</div>";
  }
  function discTitle(preset, params) {
    if (preset && preset.genre === "16" && params.genre === "16") return { t: t("discAnimeT"), s: t("discAnimeS") };
    var mt = params.media_type || (preset && preset.media_type) || "movie";
    if (mt === "tv") return { t: t("discShowsT"), s: t("discShowsS") };
    if (mt === "all") return { t: t("discBrowseT"), s: t("discBrowseS") };
    return { t: t("discMoviesT"), s: t("discMoviesS") };
  }
  function syncDiscoverHash() {
    var p = discState.params;
    var out = {};
    ["media_type", "provider", "genre", "year", "origin_country"].forEach(function (k) { if (p[k]) out[k] = p[k]; });
    if (p.sort_by && p.sort_by !== "popularity.desc") out.sort_by = p.sort_by;
    var qs = buildQuery(out);
    try { history.replaceState(null, "", "#/discover" + (qs ? "?" + qs : "")); } catch (e) { /* ignore */ }
  }
  function renderDiscover(view, r) {
    var preset = r.preset || {};
    var params = { media_type: "movie", sort_by: "popularity.desc" };
    Object.keys(preset).forEach(function (k) { params[k] = preset[k]; });
    ["media_type", "provider", "genre", "year", "origin_country", "sort_by"].forEach(function (k) {
      if (r.params[k]) params[k] = r.params[k];
    });
    discState = { params: params, page: 1, totalPages: 1, preset: preset, title: "" };
    var head = discTitle(preset, params);
    discState.title = head.t;
    view.innerHTML = '<div class="wrap page-pad">' +
      '<h1 class="page-title">' + esc(head.t) + "</h1>" +
      '<div class="discover-head"><p class="page-sub" id="disc-note" style="margin:0"></p></div>' +
      filterBarHTML(params) +
      '<p class="filter-active-note" id="disc-active"></p>' +
      '<div class="media-grid grid" id="disc-grid">' + skeletonCards(12) + "</div>" +
      '<div class="load-more-row"><button type="button" class="btn-ghost hidden" id="disc-more" data-action="disc-more">' + esc(t("loadMore")) + "</button></div>" +
      '<p class="disc-end hidden" id="disc-end" style="text-align:center;color:var(--text-secondary);margin:8px 0 24px">' + esc(t("reachedEnd")) + "</p>" +
      "</div>";
    var providerSelect = $("#flt-provider");
    Api.getHome().then(function (home) {
      if ($("#flt-provider") !== providerSelect) return;
      J.PROVIDERS = home.providers;
      var selected = providerSelect.value || params.provider || "";
      providerSelect.innerHTML = '<option value="">' + esc(t("allProviders")) + '</option>' + home.providers.map(function (p) {
        return '<option value="' + escAttr(p.id) + '">' + esc(p.name) + '</option>';
      }).join("");
      if (selected && !home.providers.some(function (p) { return String(p.id) === String(selected); })) {
        providerSelect.insertAdjacentHTML("beforeend", '<option value="' + escAttr(selected) + '">' + esc(selected) + '</option>');
      }
      providerSelect.value = selected;
      discActiveNote();
    }).catch(function () { /* discover remains usable if provider metadata is unavailable */ });
    loadDiscover(false);
  }
  function discActiveNote() {
    var p = discState.params, parts = [];
    function nameOfProvider(id) { var f = (J.PROVIDERS || []).filter(function (x) { return String(x.id) === String(id); })[0]; return f ? f.name : id; }
    function nameOfCountry(c) { return I18N[currentLang()]["c_" + c] ? t("c_" + c) : c; }
    if (p.genre) parts.push((J.genreNameOf ? J.genreNameOf(p.genre) : J.GENRES[p.genre]) || p.genre);
    if (p.year) parts.push(p.year);
    if (p.provider) parts.push(nameOfProvider(p.provider));
    if (p.origin_country) parts.push(nameOfCountry(p.origin_country));
    var el = $("#disc-active");
    if (!el) return;
    el.innerHTML = parts.length ? esc(t("filteredBy")) + esc(parts.join(" · ")) + '<button type="button" data-action="disc-clear">' + esc(t("clearFilters")) + "</button>" : "";
  }
  function loadDiscover(append) {
    var grid = $("#disc-grid");
    if (!grid) return;
    if (append && discLoading) return;
    var requestId = ++discRequestId;
    var requestGrid = grid;
    var params = {};
    Object.keys(discState.params).forEach(function (k) { params[k] = discState.params[k]; });
    params.page = discState.page;
    discLoading = true;
    if (!append) grid.innerHTML = skeletonCards(12);
    Api.discover(params).then(function (data) {
      if (requestId !== discRequestId || $("#disc-grid") !== requestGrid) return;
      discLoading = false;
      registerItems(data.results);
      discState.totalPages = data.total_pages || 1;
      var note = $("#disc-note");
      if (note) note.textContent = data.total_results + t(data.total_results === 1 ? "titlesOne" : "titlesOther");
      discActiveNote();
      if (!append) grid.innerHTML = "";
      if (!data.results.length && !append) {
        grid.innerHTML = '<div style="grid-column:1/-1">' + emptyState(I.film, t("noMatchT"), t("noMatch"), '<button type="button" class="btn-ghost" data-action="disc-clear">' + esc(t("clearFilters")) + "</button>") + "</div>";
      } else {
        grid.insertAdjacentHTML("beforeend", data.results.map(function (it) { return mediaCard(it); }).join(""));
      }
      enhanceImages(grid);
      var more = $("#disc-more");
      var atEnd = discState.page >= discState.totalPages;
      if (more) { more.classList.toggle("hidden", atEnd); more.disabled = !!discLoading; }
      var endEl = $("#disc-end");
      if (endEl) endEl.classList.toggle("hidden", !atEnd);
    }).catch(function (err) {
      if (requestId !== discRequestId || $("#disc-grid") !== requestGrid) return;
      discLoading = false;
      if (append) discState.page = Math.max(1, params.page - 1);
      if (!append) grid.innerHTML = '<div style="grid-column:1/-1">' + errorPanelHTML(err, "retry-disc") + "</div>";
      else toast(t("loadMoreFail"));
    });
  }

  /* ---------------- 搜索页 ---------------- */
  var searchState = { q: "", type: "all", page: 1, totalPages: 1 };
  var searchRequestId = 0, searchMoreLoading = false;
  function popularSearches() { return isZh() ? ["沙丘", "蝙蝠侠", "复仇者联盟", "疾速追杀", "绝命毒师", "进击的巨人", "蜘蛛侠", "奥本海默"] : ["Dune", "Batman", "Avengers", "John Wick", "Breaking Bad", "Attack on Titan", "Spider-Man", "Oppenheimer"]; }
  function renderSearch(view, initialQ) {
    searchRequestId++;
    searchMoreLoading = false;
    searchState = { q: "", type: "all", page: 1, totalPages: 1 };
    view.innerHTML = '<div class="search-page"><div class="search-bg"></div><div class="search-glow g1"></div><div class="search-glow g2"></div>' +
      '<div class="wrap page-pad"><div class="search-inner">' +
        '<h1 class="search-title">' + esc(t("readyAdventure")) + "</h1>" +
        '<div class="search-box">' + I.search +
          '<label class="sr-only" for="search-input">' + esc(t("searchLabel")) + "</label>" +
          '<input id="search-input" type="search" autocomplete="off" placeholder="' + escAttr(t("searchPh")) + '" value="' + escAttr(initialQ || "") + '">' +
          '<button type="button" class="search-clear" id="search-clear" data-action="clear-search" aria-label="' + escAttr(t("clearSearch")) + '">' + I.x + "</button></div>" +
        '<div class="chip-row" aria-label="' + escAttr(t("popularSearches")) + '">' + popularSearches().map(function (c) {
          return '<button type="button" class="chip" data-action="search-chip" data-q="' + escAttr(c) + '">' + esc(c) + "</button>";
        }).join("") + "</div>" +
        '<div class="search-type-row" role="group" aria-label="' + escAttr(t("filterByType")) + '">' +
          [["all", t("typeAll")], ["movie", t("typeMovie")], ["tv", t("typeTv")]].map(function (t) {
            return '<button type="button" class="type-chip' + (t[0] === "all" ? " active" : "") + '" data-action="search-type" data-type="' + t[0] + '">' + t[1] + "</button>";
          }).join("") + "</div>" +
      "</div>" +
      '<div id="search-results" style="margin-top:8px"></div>' +
      "</div></div>";
    var input = $("#search-input");
    var onInput = debounce(function () { runSearch(input.value, true); }, 350);
    input.addEventListener("input", function () {
      searchRequestId++;
      searchMoreLoading = false;
      var clear = $("#search-clear");
      if (clear) clear.style.display = input.value ? "inline-flex" : "none";
      onInput();
    });
    var clearBtn = $("#search-clear");
    if (clearBtn) clearBtn.style.display = input.value ? "inline-flex" : "none";
    if (initialQ) runSearch(initialQ, true);
    else showTrending();
  }
  function showTrending() {
    var box = $("#search-results");
    if (!box) return;
    var requestId = ++searchRequestId;
    searchMoreLoading = false;
    box.innerHTML = '<h2 class="search-results-head">' + esc(t("trendingToday")) + '</h2><div class="search-grid grid" id="search-grid">' + skeletonCards(10) + "</div>";
    Api.discover({ sort_by: "popularity.desc", page: 1 }).then(function (data) {
      if (requestId !== searchRequestId || $("#search-results") !== box) return;
      registerItems(data.results);
      var g = $("#search-grid");
      if (g) { g.innerHTML = data.results.map(function (it) { return mediaCard(it); }).join(""); enhanceImages(g); }
    }).catch(function (err) { if (requestId === searchRequestId && $("#search-results") === box) box.innerHTML = errorPanelHTML(err, "retry-search"); });
  }
  function runSearch(q, reset) {
    var box = $("#search-results");
    if (!box) return;
    if (!reset && searchMoreLoading) return;
    q = (q || "").trim();
    searchState.q = q;
    if (reset) searchState.page = 1;
    if (!q) { showTrending(); return; }
    var requestId = ++searchRequestId;
    var requestBox = box;
    if (reset) searchMoreLoading = false;
    else searchMoreLoading = true;
    var requestType = searchState.type, requestPage = searchState.page;
    if (reset) box.innerHTML = '<h2 class="search-results-head">' + esc(t("resultsFor", { q: q })) + '</h2><div class="search-grid grid" id="search-grid">' + skeletonCards(10) + "</div>";
    Api.search(q, requestType, requestPage).then(function (data) {
      if (requestId !== searchRequestId || $("#search-results") !== requestBox || searchState.q !== q || searchState.type !== requestType || searchState.page !== requestPage) return;
      searchMoreLoading = false;
      registerItems(data.results);
      searchState.totalPages = data.total_pages || 1;
      var g = $("#search-grid");
      if (!g) return;
      if (reset) g.innerHTML = "";
      if (!data.results.length && reset) {
        g.innerHTML = '<div style="grid-column:1/-1">' + emptyState(I.search, t("noResultsT", { q: q }), t("noResults"), '<button type="button" class="btn-ghost" data-action="clear-search">' + esc(t("clearSearch")) + "</button>") + "</div>";
        return;
      }
      g.insertAdjacentHTML("beforeend", data.results.map(function (it) { return mediaCard(it); }).join(""));
      enhanceImages(g);
      var old = $("#search-more-row"); if (old) old.remove();
      var oldEnd = $("#search-end"); if (oldEnd) oldEnd.remove();
      if (searchState.page < searchState.totalPages) {
        box.insertAdjacentHTML("beforeend", '<div class="load-more-row" id="search-more-row"><button type="button" class="btn-ghost" data-action="search-more">' + esc(t("loadMore")) + "</button></div>");
      } else if (data.results.length) {
        box.insertAdjacentHTML("beforeend", '<p id="search-end" style="text-align:center;color:var(--text-secondary);margin:16px 0">' + esc(t("reachedEnd")) + "</p>");
      }
    }).catch(function (err) {
      if (requestId !== searchRequestId || $("#search-results") !== requestBox) return;
      searchMoreLoading = false;
      if (!reset) searchState.page = Math.max(1, requestPage - 1);
      var inpNow = $("#search-input");
      if (inpNow && inpNow.value !== q) inpNow.value = q;
      if (reset) box.innerHTML = errorPanelHTML(err, "retry-search");
      else toast(t("loadMoreResultsFail"));
    });
  }

  /* ---------------- 详情页 ---------------- */
  function skeletonDetailHTML() {
    return '<div class="skl skl-hero" style="height:min(92vh,760px)"></div><div class="wrap">' +
      '<div class="skl-bar" style="margin:32px 0 14px"></div><div class="skl-row">' + skeletonCards(5) + "</div></div>";
  }
  function castHTML(cast) {
    if (!cast || !cast.length) return "";
    var items = cast.map(function (c) {
      var initials = (c.name || "?").split(" ").map(function (w) { return w[0]; }).slice(0, 2).join("").toUpperCase();
      var img = c.profile_path ? '<img src="' + J.imgUrl(c.profile_path, "w185") + '" alt="" loading="lazy" decoding="async">' : "";
      return '<div class="cast-item"><div class="cast-avatar">' + (img || '<span class="cast-initials">' + esc(initials) + "</span>") + "</div>" +
        '<div class="cast-name">' + esc(c.name) + '</div><div class="cast-char">' + esc(c.character || "") + "</div></div>";
    }).join("");
    return '<section class="section wrap" aria-label="' + escAttr(t("cast")) + '"><div class="section-head"><h2 class="section-title">' + esc(t("cast")) + '</h2></div><div class="cast-scroll">' + items + "</div></section>";
  }
  function infoTableHTML(d) {
    var rows = [];
    rows.push([t("status"), statusText(d.status)]);
    rows.push([t("languageLbl"), J.langName(d.original_language || "en")]);
    rows.push([t("released"), d.release_date ? J.fmtDate(d.release_date) : "—"]);
    if (d.media_type === "movie") {
      rows.push([t("runtime"), d.runtime ? d.runtime + " " + t("minutes") : "—"]);
    } else if (d.seasons && d.seasons.length) {
      var eps = d.seasons.reduce(function (a, s) { return a + (s.episode_count || 0); }, 0);
      rows.push([t("seasonsLbl"), d.seasons.length + (d.seasons.length === 1 ? t("seasonOne") : t("seasonOther"))]);
      rows.push([t("episodesLbl"), String(eps)]);
    }
    if (d.certification) rows.push([t("certification"), d.certification]);
    if (d.budget) rows.push([t("budget"), d.budget]);
    if (d.box_office) rows.push([t("boxOffice"), d.box_office]);
    return '<aside class="info-table" aria-label="' + escAttr(t("detailsAria")) + '">' + rows.map(function (r) {
      return '<div class="info-row"><span class="k">' + esc(r[0]) + '</span><span class="v">' + esc(r[1]) + "</span></div>";
    }).join("") + "</aside>";
  }
  function episodeBarHTML(d) {
    var vs = validSeasonsOf(d);
    if (d.media_type !== "tv" || !vs.length) return "";
    var sOpts = vs.map(function (s, i) {
      return '<option value="' + s.season_number + '"' + (i === 0 ? " selected" : "") + ">" + esc(t("seasonOpt", { n: s.season_number })) + "</option>";
    }).join("");
    var firstCount = Number(vs[0].episode_count);
    var eOpts = "";
    for (var i = 1; i <= firstCount; i++) eOpts += '<option value="' + i + '"' + (i === 1 ? " selected" : "") + ">" + esc(t("episodeOpt", { n: i })) + "</option>";
    return '<div class="episode-bar"><span class="ep-label">' + esc(t("episodes")) + '</span>' +
      '<div class="select-wrap"><label class="sr-only" for="ep-season">' + esc(t("season")) + '</label><select id="ep-season">' + sOpts + "</select><span class=\"chev\">" + I.chevDown + '</span></div>' +
      '<div class="select-wrap"><label class="sr-only" for="ep-episode">' + esc(t("episode")) + '</label><select id="ep-episode">' + eOpts + "</select><span class=\"chev\">" + I.chevDown + "</span></div></div>";
  }
  function detailHTML(d) {
    var bg = (d.images && d.images.backdrops && d.images.backdrops[0] && J.imgUrl(d.images.backdrops[0].file_path, "w1280")) || backdropUrl(d, "w1280");
    var genres = (d.genres || []).map(function (g) { return esc(g.name); }).join(" • ");
    var meta = [d.year, d.certification ? '<span class="cert-badge">' + esc(d.certification) + "</span>" : "", I.star + "<span>" + voteText(d) + "</span>", d.runtime ? d.runtime + " min" : ""].filter(Boolean).join("");
    var metaRow = '<div class="detail-meta">' + (yearText(d) ? "<span>" + esc(yearText(d)) + "</span>" : "") + (d.certification ? '<span class="cert-badge">' + esc(d.certification) + "</span>" : "") + "<span>" + I.star + " " + esc(t("tmdbRating")) + " " + voteText(d) + "</span>" + (d.runtime ? "<span>" + Number(d.runtime) + " " + esc(t("minutes")) + "</span>" : "") + "</div>";
    var downloadBtn = '<button type="button" class="btn-round" disabled aria-disabled="true" title="' + escAttr(t("downloadsNA")) + '" aria-label="' + escAttr(t("downloadsNA")) + '">' + I.download + "</button>";
    var html = '<section class="detail-hero">' +
      (bg ? '<img class="detail-bg" src="' + bg + '" alt="" loading="eager" fetchpriority="high">' : "") +
      '<div class="hero-preview detail-preview" data-detail-preview-host data-autoplay="false" aria-hidden="true"></div>' +
      '<div class="hero-fade-l"></div><div class="hero-fade-b"></div>' +
      infoTableHTML(d) +
      '<div class="detail-content"><div class="wrap"><div class="detail-inner">' +
        '<h1 class="detail-title-fallback">' + esc(d.title) + "</h1>" +
        (genres ? '<p class="detail-genres">' + genres + "</p>" : "") +
        '<div class="detail-actions">' + (d.media_type === "tv"
          ? (validSeasonsOf(d).length ? playBtnHTML(d, Number(validSeasonsOf(d)[0].season_number), 1) : playBtnHTML(d, null, null, t("play"), true))
          : playBtnHTML(d)) + saveBtnHTML(d) + downloadBtn + "</div>" +
        (d.media_type === "tv" && !validSeasonsOf(d).length ? '<p class="no-episodes" role="status">' + (d._seasonsMissing ? esc(t("episodesFail")) : esc(t("noEpisodes"))) + '</p>' : "") +
        metaRow +
        (d.created_by ? '<p class="detail-creator">' + esc(t("creator")) + ': <b>' + esc(d.created_by) + "</b></p>" : "") +
        (d.director ? '<p class="detail-creator">' + esc(t("director")) + ': <b>' + esc(d.director) + "</b></p>" : "") +
        '<p class="detail-overview clamped" id="detail-overview">' + esc(d.overview || "") + "</p>" +
        '<button type="button" class="read-more" data-action="read-more" aria-expanded="false">' + esc(t("readMore")) + "</button>" +
        '<div class="rating-badges"><span class="score-item">' + esc(t("tmdbRating")) + " " + voteText(d) + '</span></div>' +
        episodeBarHTML(d) +
      "</div></div></div></section>";
    html += '<div class="detail-below wrap">' + castHTML(d.credits && d.credits.cast) + '<div id="detail-collection"></div></div>';
    if (d.similar && d.similar.length) {
      html += '<div id="similar-section">' + railHTML("similar", t("similar"), d.similar, { poster: true, seeAll: "#/discover?media_type=" + d.media_type }) + "</div>";
    }
    return html;
  }
  function renderDetail(view, type, id) {
    view.innerHTML = skeletonDetailHTML();
    var version = renderVersion;
    Api.getDetail(type, id).then(function (d) {
      if (version !== renderVersion) return;
      registerItems([d]);
      registerItems(d.similar);
      view.innerHTML = detailHTML(d);
      enhanceImages(view);
      if (d.belongs_to_collection) loadCollectionBanner(d.belongs_to_collection);
      var ss = $("#ep-season"), ee = $("#ep-episode");
      if (ss && ee) {
        ss.addEventListener("change", function () {
          var s = validSeasonsOf(d).filter(function (x) { return String(x.season_number) === ss.value; })[0];
          var count = s ? Number(s.episode_count) : 0;
          var opts = "";
          for (var i = 1; i <= count; i++) opts += '<option value="' + i + '"' + (i === 1 ? " selected" : "") + ">" + esc(t("episodeOpt", { n: i })) + "</option>";
          ee.innerHTML = opts;
          syncDetailPlayBtn(d);
        });
        ee.addEventListener("change", function () { syncDetailPlayBtn(d); });
      }
    }).catch(function (err) {
      if (version !== renderVersion) return;
      view.innerHTML = '<div class="page-pad">' + errorPanelHTML(err, "retry-detail") + "</div>";
    });
  }
  function syncDetailPlayBtn(d) {
    var btn = $('.detail-actions [data-action="play"]');
    var ss = $("#ep-season"), ee = $("#ep-episode");
    if (btn && ss && ee) { btn.setAttribute("data-season", ss.value); btn.setAttribute("data-episode", ee.value); }
  }
  function loadCollectionBanner(col) {
    var host = $("#detail-collection");
    if (!host) return;
    var version = renderVersion;
    Api.getCollection(col.id).then(function (data) {
      if (version !== renderVersion || $("#detail-collection") !== host) return;
      var cItems = data.items || data.parts || [];
      registerItems(cItems);
      var colName = col.name || col.title || data.name || data.title || "";
      var banner = '<section class="section" aria-label="' + escAttr(t("collectionLbl")) + '"><a class="collection-banner" href="#/collection/' + col.id + '">' +
        '<span><span class="eyebrow">' + esc(t("collectionLbl")) + '</span><h3>' + esc(t("moreIn", { name: colName })) + "</h3><p>" + esc(t("watchSaga")) + "</p></span>" +
        '<span class="cb-arrow">' + I.chevRight + "</span></a></section>";
      host.innerHTML = banner + railHTML("collection-" + col.id, colName || t("collectionFallback"), cItems, {});
    }).catch(function () { host.innerHTML = ""; });
  }

  /* ---------------- 合集页 ---------------- */
  function renderCollection(view, id) {
    view.innerHTML = '<div class="wrap page-pad"><div class="skl" style="height:280px;border-radius:20px;margin-bottom:28px"></div><div class="skl-grid">' + skeletonCards(8) + "</div></div>";
    var version = renderVersion;
    Api.getCollection(id).then(function (data) {
      if (version !== renderVersion) return;
      var cItems = data.items || data.parts || [];
      registerItems(cItems);
      var bg = J.imgUrl(data.backdrop_path, "w1280");
      var hero = '<div class="collection-hero">' + (bg ? '<img src="' + bg + '" alt="" loading="eager">' : '<div style="height:280px;background:var(--surface)"></div>') +
        '<div class="ch-grad"></div><div class="ch-meta"><span class="eyebrow">' + esc(t("collectionLbl")) + '</span><h1>' + esc(data.name || data.title || "") + "</h1>" +
        (data.overview ? "<p>" + esc(data.overview) + "</p>" : "") + "</div></div>";
      view.innerHTML = '<div class="wrap page-pad">' + hero +
        '<div class="media-grid grid">' + cItems.map(function (it) { return mediaCard(it); }).join("") + "</div></div>";
      enhanceImages(view);
    }).catch(function (err) {
      if (version !== renderVersion) return;
      view.innerHTML = '<div class="page-pad">' + errorPanelHTML(err, "retry-collection") + "</div>";
    });
  }

  /* ---------------- My List ---------------- */
  function renderMyList(view) {
    var keys = getListKeys();
    var snaps = lsGet(LS_SNAP, {});
    var items = keys.map(function (k) { return snaps[k] || itemCache[k] || null; });
    var snapLang = lsGet("mylist_item_languages", {}), version = renderVersion, language = currentLang();
    var missing = keys.filter(function (k, i) { return !items[i] || snapLang[k] !== language; });
    function paint(list) {
      registerItems(list);
      var head = '<div class="wrap page-pad"><h1 class="page-title">' + esc(t("mylist")) + '</h1><p class="page-sub">' + list.length + esc(t(list.length === 1 ? "savedOne" : "savedOther")) + "</p>";
      if (!list.length) {
        head += emptyState(I.bookmark, t("nothingSavedT"), t("nothingSaved"), '<a class="btn-ghost" href="#/movies">' + esc(t("browseMovies")) + "</a>");
      } else {
        head += '<div class="media-grid grid">' + list.map(function (it) {
          return '<div style="position:relative">' + mediaCard(it) +
            '<button type="button" class="btn-round" style="position:absolute;top:8px;right:8px;width:36px;height:36px;z-index:4;background:rgba(20,25,38,.85)" data-action="toggle-list" data-key="' + keyOf(it) + '" aria-label="' + escAttr(t("removeFromList", { t: it.title })) + '">' + I.x + "</button></div>";
        }).join("") + "</div>";
      }
      view.innerHTML = head + "</div>";
      enhanceImages(view);
    }
    if (!keys.length) { paint([]); return; }
    paint(items.filter(Boolean));
    if (missing.length) {
      Promise.all(missing.map(function (k) {
        var parts = k.split(":");
        return Api.getDetail(parts[0], parts[1]).then(function (d) {
          if (version !== renderVersion) return null;
          var snaps2 = lsGet(LS_SNAP, {}); snaps2[k] = d; lsSet(LS_SNAP, snaps2);
          var langs2 = lsGet("mylist_item_languages", {}); langs2[k] = language; lsSet("mylist_item_languages", langs2);
          return d;
        }).catch(function () { return null; });
      })).then(function (fetched) {
        if (version !== renderVersion) return;
        var all = keys.map(function (k) { return fetched.filter(Boolean).filter(function (d) { return keyOf(d) === k; })[0] || snaps[k] || itemCache[k] || null; }).filter(Boolean);
        paint(all);
      });
    }
  }

  /* ---------------- PlayerShell（只消费已授权 sources） ---------------- */
  var playerCtx = null;
  function playerStateHTML(icon, title, text, buttonsHTML, spinner) {
    return (spinner ? '<div class="spinner" role="status" aria-label="' + escAttr(t("loading")) + '"></div>' : '<div class="ps-icon">' + icon + "</div>") +
      "<h3>" + esc(title) + "</h3><p>" + esc(text) + "</p>" +
      (buttonsHTML ? '<div class="ps-actions">' + buttonsHTML + "</div>" : "");
  }
  function openPlayer(itemLike, season, episode, openerEl) {
    destroyHeroPreview();
    var previousOverflow = playerCtx ? playerCtx.prevOverflow : document.body.style.overflow;
    closePlayer(true);
    registerItems([itemLike]);
    recordHistory(itemLike, season, episode);
    var ctx = playerCtx = {
      item: itemLike, season: season || null, episode: episode || null,
      sources: [], current: -1, failed: {}, timer: null, loaded: false, iframe: null,
      returnFocus: openerEl || null, prevOverflow: previousOverflow
    };
    var root = $("#player-root");
    root.innerHTML =
      '<div class="player-overlay" role="dialog" aria-modal="true" aria-label="' + escAttr(t("playerLbl", { t: itemLike.title })) + '">' +
        '<div class="player-topbar">' +
          '<button type="button" class="player-back" data-action="player-close" aria-label="' + escAttr(t("backDetails")) + '">' + I.arrowLeft + "</button>" +
          '<div class="player-title">' + esc(itemLike.title) + (season ? '<span style="color:var(--text-tertiary);font-weight:500"> · ' + esc(t("seasonOpt", { n: season })) + " " + esc(t("episodeOpt", { n: episode })) + "</span>" : "") + "</div>" +
          '<div class="server-row" id="server-row" role="group" aria-label="' + escAttr(t("servers")) + '"></div>' +
        "</div>" +
        '<div class="player-stage"><div class="player-frame-box" id="player-box">' +
          '<div class="player-state" id="player-state" aria-live="polite">' +
            playerStateHTML("", t("gettingReady"), t("gettingReadySub"), "", true) +
          "</div>" +
        "</div></div></div>";
    document.body.style.overflow = "hidden";
    var back = $(".player-back", root);
    if (back) back.focus();
    var params = { media_type: itemLike.media_type, tmdb_id: itemLike.id };
    if (season) { params.season = season; params.episode = episode; }
    Api.getPlayback(params).then(function (data) {
      if (playerCtx !== ctx) return;
      var sources = Array.isArray(data && data.sources) ? data.sources.filter(function (s) {
        return s && !!authorizedIframeUrl(s.url);
      }).map(function (s) {
        return { type: s.type || "iframe", url: authorizedIframeUrl(s.url), label: s.label || s.provider_name || s.name || s.provider_id || s.id || t("servers") };
      }) : [];
      if (!data || data.playable !== true || !sources.length) {
        ctx.sources = [];
        showNoServers();
        return;
      }
      ctx.sources = sources;
      paintServerChips();
      trySource(0);
    }).catch(function () {
      if (playerCtx !== ctx) return;
      setPlayerState(playerStateHTML(I.alertCircle, t("loadFailedT"), t("loadFailedReq"),
        '<button type="button" class="btn-play" data-action="player-retry" style="height:44px">' + I.play + "<span>" + esc(t("retry")) + "</span></button>" +
        '<button type="button" class="btn-ghost" data-action="player-close">' + esc(t("backDetails")) + "</button>"));
      focusRetry();
    });
  }
  function setPlayerState(html) {
    var st = $("#player-state");
    if (st) st.innerHTML = html;
  }
  function focusRetry() {
    var ctx = playerCtx;
    setTimeout(function () { var b = $('[data-action="player-retry"]'); if (playerCtx === ctx && b) b.focus(); }, 60);
  }
  function removePlayerIframe() {
    if (playerCtx && playerCtx.iframe && playerCtx.iframe.parentNode) playerCtx.iframe.parentNode.removeChild(playerCtx.iframe);
    if (playerCtx) playerCtx.iframe = null;
  }
  function paintServerChips() {
    var row = $("#server-row");
    if (!row || !playerCtx) return;
    row.innerHTML = playerCtx.sources.map(function (s, i) {
      var failed = !!playerCtx.failed[i];
      var active = i === playerCtx.current;
      return '<button type="button" class="server-chip' + (active ? " active" : "") + (failed ? " unavailable" : "") + '" data-action="player-server" data-index="' + i + '"' + (failed ? ' disabled aria-disabled="true"' : "") + ">" +
        (failed ? '<span class="dot" aria-hidden="true"></span>' : "") + esc(s.label || t("serverN", { n: i + 1 })) + "</button>";
    }).join("");
  }
  function nextAvailable(from) {
    if (!playerCtx) return -1;
    for (var i = from + 1; i < playerCtx.sources.length; i++) if (!playerCtx.failed[i]) return i;
    for (var j = 0; j < playerCtx.sources.length; j++) if (!playerCtx.failed[j]) return j;
    return -1;
  }
  function trySource(i) {
    if (!playerCtx) return;
    var ctx = playerCtx;
    var box = $("#player-box");
    if (!box || i < 0 || i >= ctx.sources.length) { showNoServers(); return; }
    ctx.current = i;
    ctx.loaded = false;
    paintServerChips();
    setPlayerState(playerStateHTML("", t("gettingReady"), t("gettingReadySub"), "", true));
    removePlayerIframe();
    if (ctx.timer) clearTimeout(ctx.timer);
    if (ctx.sources[i].type === "mp4") {
      var video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "auto";
      video.src = ctx.sources[i].url;
      video.addEventListener("canplay", function () {
        if (playerCtx !== ctx || ctx.iframe !== video || ctx.current !== i) return;
        ctx.loaded = true;
        if (ctx.timer) clearTimeout(ctx.timer);
        var vst = $("#player-state");
        if (vst) vst.innerHTML = "";
      });
      video.addEventListener("error", function () { failPlayerSource(ctx, i, video); });
      box.appendChild(video);
      ctx.iframe = video;
      ctx.timer = setTimeout(function () { failPlayerSource(ctx, i, video); }, 8000);
      return;
    }
    var iframe = document.createElement("iframe");
    iframe.title = t("playerTitle");
    iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
    iframe.setAttribute("allowfullscreen", "");
    iframe.referrerPolicy = "no-referrer";
    iframe.src = ctx.sources[i].url;
    iframe.addEventListener("load", function () {
      if (playerCtx !== ctx || ctx.iframe !== iframe || ctx.current !== i) return;
      ctx.loaded = true;
      if (ctx.timer) clearTimeout(ctx.timer);
      var st = $("#player-state");
      if (st) st.innerHTML = "";
    });
    iframe.addEventListener("error", function () { failPlayerSource(ctx, i, iframe); });
    box.appendChild(iframe);
    ctx.iframe = iframe;
    ctx.timer = setTimeout(function () {
      failPlayerSource(ctx, i, iframe);
    }, 8000);
  }
  function failPlayerSource(ctx, i, iframe) {
    if (playerCtx !== ctx || ctx.current !== i || ctx.iframe !== iframe || ctx.loaded) return;
    if (ctx.timer) clearTimeout(ctx.timer);
    ctx.timer = null;
    ctx.failed[i] = true;
    paintServerChips();
    removePlayerIframe();
    var next = nextAvailable(i);
    if (next >= 0 && next !== i) trySource(next);
    else showLoadFailed();
  }
  function showLoadFailed() {
    if (!playerCtx) return;
    removePlayerIframe();
    setPlayerState(playerStateHTML(I.alertCircle, t("loadFailedT"), t("loadFailed"),
      '<button type="button" class="btn-play" data-action="player-retry" style="height:44px">' + I.play + "<span>" + esc(t("retry")) + "</span></button>" +
      '<button type="button" class="btn-ghost" data-action="player-close">' + esc(t("backDetails")) + "</button>"));
    focusRetry();
  }
  function showNoServers() {
    if (!playerCtx) return;
    removePlayerIframe();
    setPlayerState(playerStateHTML(I.playSlash, t("noSourceT"), t("noSource"),
      '<button type="button" class="btn-play" data-action="player-retry" style="height:44px">' + I.play + "<span>" + esc(t("retry")) + "</span></button>" +
      '<button type="button" class="btn-ghost" data-action="player-close">' + esc(t("backDetails")) + "</button>" +
      '<button type="button" class="text-btn" data-action="player-browse-similar">' + esc(t("browseSimilar")) + "</button>"));
    focusRetry();
  }
  function closePlayer(silent) {
    var closingCtx = playerCtx;
    if (closingCtx && closingCtx.timer) clearTimeout(closingCtx.timer);
    var wasOpen = !!playerCtx;
    playerCtx = null;
    var root = $("#player-root");
    if (root) root.innerHTML = "";
    if (wasOpen) {
      document.body.style.overflow = closingCtx.prevOverflow || "";
      scheduleHeroPreview();
      if (!silent && closingCtx.returnFocus && document.body.contains(closingCtx.returnFocus)) {
        try { closingCtx.returnFocus.focus(); } catch (e) { /* ignore */ }
      }
    }
  }

  /* ---------------- 全局事件 ---------------- */
  document.addEventListener("click", function (e) {
    var pop = $("#settings-pop");
    var settingsBtn = e.target.closest ? e.target.closest(".js-settings") : null;
    if (pop && !settingsBtn && !(e.target.closest && e.target.closest("#settings-pop"))) pop.classList.add("hidden");

    var target = e.target.closest ? e.target.closest("[data-action]") : null;
    if (!target) return;
    var action = target.getAttribute("data-action");

    if (action === "toggle-lang") { setLanguage(isZh() ? "en-US" : "zh-CN"); }
    else if (action === "toggle-settings") { if (pop) pop.classList.toggle("hidden"); }
    else if (action === "preview-sound") { togglePreviewSound(); }
    else if (action === "toggle-motion") {
      var s = getSettings(); s.reduceMotion = !s.reduceMotion; lsSet(LS_SET, s); applySettings();
      if (s.reduceMotion) { stopHero(); if (currentRoute.name === "home") scheduleHeroPreview(); }
      else if (currentRoute.name === "home") startHeroAutoplay();
      toast(s.reduceMotion ? t("motionOn") : t("motionOff"));
    }
    else if (action === "go-back") { if (history.length > 1) history.back(); else location.hash = "#/"; }
    else if (action === "toggle-list") {
      var key = target.getAttribute("data-key");
      if (key) { toggleSave(key); if (currentRoute.name === "mylist") render(); }
    }
    else if (action === "play") {
      var type = target.getAttribute("data-type"), id = Number(target.getAttribute("data-id"));
      var item = itemCache[type + ":" + id] || { id: id, media_type: type, title: target.getAttribute("data-title") || "", poster_path: null, backdrop_path: null, year: "", vote_average: 0, genre_ids: [], overview: "" };
      openPlayer(item, target.getAttribute("data-season") ? Number(target.getAttribute("data-season")) : null, target.getAttribute("data-episode") ? Number(target.getAttribute("data-episode")) : null, target);
    }
    else if (action === "hero-dot") {
      setHeroSlide(Number(target.getAttribute("data-index")));
      stopHero(); startHeroAutoplay();
    }
    else if (action === "scroll-rail") {
      var rail = document.getElementById(target.getAttribute("data-target"));
      if (rail) rail.scrollBy({ left: rail.clientWidth * 0.8, behavior: prefersReduced() ? "auto" : "smooth" });
    }
    else if (action === "retry-page") { render(); }
    else if (action === "retry-home") { renderHome($("#view")); }
    else if (action === "retry-disc") { loadDiscover(false); }
    else if (action === "retry-search") {
      var sq = searchState.q || (($("#search-input") || {}).value || "");
      var si = $("#search-input");
      if (si && si.value !== sq) si.value = sq;
      if (sq) runSearch(sq, true);
      else showTrending();
    }
    else if (action === "retry-detail") { render(); }
    else if (action === "retry-collection") { render(); }
    else if (action === "read-more") {
      var ov = $("#detail-overview");
      if (ov) {
        var clamped = ov.classList.toggle("clamped");
        target.textContent = clamped ? t("readMore") : t("showLess");
        target.setAttribute("aria-expanded", clamped ? "false" : "true");
      }
    }
    else if (action === "disc-clear") {
      var presetGenre = discState.preset && discState.preset.genre ? String(discState.preset.genre) : "";
      discState.params = { media_type: discState.params.media_type || "movie", sort_by: "popularity.desc" };
      if (presetGenre) discState.params.genre = presetGenre;
      discState.page = 1;
      syncDiscoverHash();
      ["genre", "year", "provider", "origin_country"].forEach(function (k) {
        var sel = document.getElementById("flt-" + k); if (sel) sel.value = "";
      });
      var ss = document.getElementById("flt-sort_by"); if (ss) ss.value = "popularity.desc";
      loadDiscover(false);
    }
    else if (action === "disc-more") {
      if (!discLoading && discState.page < discState.totalPages) { discState.page++; loadDiscover(true); }
    }
    else if (action === "clear-search") {
      var inp = $("#search-input");
      if (inp) { inp.value = ""; inp.focus(); }
      var cb = $("#search-clear"); if (cb) cb.style.display = "none";
      searchState.type = "all"; searchState.page = 1;
      $$(".type-chip").forEach(function (c) { c.classList.toggle("active", c.getAttribute("data-type") === "all"); });
      showTrending();
    }
    else if (action === "search-chip") {
      var q = target.getAttribute("data-q");
      var inp2 = $("#search-input");
      if (inp2) { inp2.value = q; var cb2 = $("#search-clear"); if (cb2) cb2.style.display = "inline-flex"; }
      runSearch(q, true);
    }
    else if (action === "search-type") {
      searchState.type = target.getAttribute("data-type");
      $$(".type-chip").forEach(function (c) { c.classList.toggle("active", c === target); });
      if (searchState.q) runSearch(searchState.q, true);
    }
    else if (action === "search-more") {
      if (!searchMoreLoading && searchState.page < searchState.totalPages) { searchState.page++; runSearch(searchState.q, false); }
    }
    else if (action === "player-close") { closePlayer(false, playerCtx); }
    else if (action === "player-retry") {
      if (playerCtx) { var retryCtx = playerCtx; var rItem = retryCtx.item, rSeason = retryCtx.season, rEpisode = retryCtx.episode, rFocus = retryCtx.returnFocus; retryCtx.failed = {}; if (retryCtx.sources.length) trySource(0); else openPlayer(rItem, rSeason, rEpisode, rFocus); }
    }
    else if (action === "player-server") {
      if (!playerCtx) return;
      var idx = Number(target.getAttribute("data-index"));
      if (playerCtx.failed[idx]) {
        playerCtx.current = idx;
        paintServerChips();
        removePlayerIframe();
        if (playerCtx.timer) clearTimeout(playerCtx.timer);
        setPlayerState(playerStateHTML(I.alertTri, t("serverNA"), t("serverNAPick"), ""));
      } else {
        trySource(idx);
      }
    }
    else if (action === "player-browse-similar") {
      if (!playerCtx) return;
      var it = playerCtx.item;
      closePlayer(true);
      var target = "#/" + it.media_type + "/" + it.id;
      if (location.hash === target) {
        var el = $("#similar-section");
        if (el) el.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth" });
      } else {
        location.hash = target;
        setTimeout(function () {
          var el2 = $("#similar-section");
          if (el2) el2.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth" });
        }, 900);
      }
    }
  });

  document.addEventListener("change", function (e) {
    var sel = e.target.closest ? e.target.closest("[data-filter]") : null;
    if (!sel) return;
    var name = sel.getAttribute("data-filter");
    discState.params[name] = sel.value || "";
    if (!sel.value) delete discState.params[name];
    discState.page = 1;
    syncDiscoverHash();
    loadDiscover(false);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (playerCtx) { closePlayer(false, playerCtx); return; }
      var pop = $("#settings-pop");
      if (pop) pop.classList.add("hidden");
    }
  });

  var onScroll = debounce(function () {
    var h = $("#site-header");
    if (h) h.classList.toggle("scrolled", window.scrollY > 40);
  }, 30);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("hashchange", render);

  applyLang();
  renderShell();
  render();
})();
