export class Config {
  static MEDIA_TILE = 'li[role="listitem"], [id^="urt:photos:"] div[role="listitem"]';
  static photoMime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  static AUTH_TOKEN = 'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
  static defaultFilename = '{user-name}_@{user-id}_{status-id}';
  static HISTORY_LIMIT = 500;
  static DOWNLOAD_TIMEOUT_MS = 45000;
  static DEFAULT_QUERY_ID = '2ICDjqPd81tulZcYrtpTuQ';
  static QUERY_ID_STORAGE_KEY = 'tmd_query_id';
  static FEATURES_STORAGE_KEY = 'tmd_features';
  static THUMB_PREFIX = 'https://pbs.twimg.com/media/';
  static CACHE_MAX_SIZE = 250;
  static PAGE_SIZE = 80;

  static INVALID_CHARS = Object.freeze({
    '\n': '　', '\t': '　', '\\': '⧹', '/': '⧸', '|': '｜', ':': '꞉',
    '*': '＊', '?': '？', '"': '″', '<': '＜', '>': '＞',
    '\u200b': '', '\u200c': '', '\u200d': '', '\u2060': '', '\ufeff': '', '🔞': ''
  });

  static INVALID_CHARS_RE = /[\n\t\\/|<>*?:"]|[\u200b-\u200d\u2060\ufeff]|🔞/g;
  static INVALID_DATE_CHARS_RE = /[\\/|<>*?:"]/g;
  static DATE_TOKEN_RE = /(YY(YY)?|MMM?|DD|hh|mm|ss|h2|ap)/g;
  static TAG_RE = /{([^{}:]+)(:[^{}]+)?}/g;
  static TCO_RE = /\s*https:\/\/t\.co\/\w+/g;
  static MEDIA_SIZE_RE = /:(orig|large|medium|small)$/;
  static GRAPHQL_QID_RE = /\/i\/api\/graphql\/([^/]+)\/TweetResultByRestId/;
  static GRAPHQL_ANY_RE = /\/i\/api\/graphql\/[^/]+\/(TweetResultByRestId|TweetDetail|HomeTimeline|HomeLatestTimeline|UserTweets|UserTweetsAndReplies|UserMedia|Likes|Bookmarks|SearchTimeline|ListLatestTweetsTimeline)/;
  static STATUS_MEDIA_INDEX_RE = /\/(?:photo|video)\/(\d+)/;

  static MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  static DEFAULT_FEATURES = {
    articles_preview_enabled: true,
    c9s_tweet_anatomy_moderator_badge_enabled: true,
    communities_web_enable_tweet_community_results_fetch: false,
    creator_subscriptions_quote_tweet_preview_enabled: false,
    creator_subscriptions_tweet_preview_api_enabled: false,
    freedom_of_speech_not_reach_fetch_enabled: true,
    graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
    longform_notetweets_consumption_enabled: true,
    longform_notetweets_inline_media_enabled: true,
    longform_notetweets_rich_text_read_enabled: true,
    premium_content_api_read_enabled: false,
    profile_label_improvements_pcf_label_in_post_enabled: true,
    responsive_web_edit_tweet_api_enabled: false,
    responsive_web_enhance_cards_enabled: false,
    responsive_web_graphql_exclude_directive_enabled: false,
    responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
    responsive_web_graphql_timeline_navigation_enabled: false,
    responsive_web_grok_analysis_button_from_backend: false,
    responsive_web_grok_analyze_button_fetch_trends_enabled: false,
    responsive_web_grok_analyze_post_followups_enabled: false,
    responsive_web_grok_image_annotation_enabled: false,
    responsive_web_grok_share_attachment_enabled: false,
    responsive_web_grok_show_grok_translated_post: false,
    responsive_web_jetfuel_frame: false,
    responsive_web_media_download_video_enabled: false,
    responsive_web_twitter_article_tweet_consumption_enabled: true,
    rweb_tipjar_consumption_enabled: true,
    rweb_video_screen_enabled: false,
    standardized_nudges_misinfo: true,
    tweet_awards_web_tipping_enabled: false,
    tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
    tweetypie_unmention_optimization_enabled: false,
    verified_phone_label_enabled: false,
    view_counts_everywhere_api_enabled: true
  };
}
