// ==UserScript==
// @name         TXD-s-Twitter-or-X-s-Downloader
// @name:zh-CN   TXD-是-推特-或-X-的-下载器
// @namespace    https://github.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader
// @version      26.12.31
// @description  One-click download of images/videos from Twitter/X, with custom filenames, passive API cache, and history.
// @description:zh-CN 一键下载 Twitter/X 图片和视频，支持被动接口缓存、自定义文件名与下载历史记录。
// @author       ONO's'Not Organization
// @homepageURL  https://github.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader
// @supportURL   https://github.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader/issues
// @license      AGPL-3.0
// @match        https://twitter.com/*
// @match        https://x.com/*
// @match        https://mobile.twitter.com/*
// @match        https://mobile.x.com/*
// @icon         data:image/svg+xml;charset=utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%231C1B1F' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 11l5 5 5-5M12 4v12'/%3E%3Cpath d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'/%3E%3C/svg%3E
// @run-at       document-start
// @connect      twimg.com
// @grant        unsafeWindow
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_download
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @grant        GM.setValue
// @grant        GM.getValue
// @grant        GM.download
// @downloadURL  https://raw.githubusercontent.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader/main/TXD.user.js
// @updateURL    https://raw.githubusercontent.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader/main/TXD.user.js
// ==/UserScript==
//
// Based on ShanksSU: https://github.com/ShanksSU/twitter-media-downloader
// Original code remains licensed under MIT. Modifications and this combined work are licensed under AGPL-3.0.

const PAGE_WIN = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;

/* Portions adapted from ShanksSU/twitter-media-downloader v0.4.2 (74f9b06).
Copyright (c) 2026 ShanksSU

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. */

class Config {
    static MEDIA_TILE = 'li[role="listitem"], [id^="urt:photos:"] div[role="listitem"]';
    static photoMime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
    static AUTH_TOKEN = 'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
    static defaultFilename = '{user-name}_@{user-id}_{status-id}';
    static HISTORY_LIMIT = 500;
    static DOWNLOAD_TIMEOUT_MS = 45000;
    static DEFAULT_QUERY_ID = '2ICDjqPd81tulZcYrtpTuQ';
    static QUERY_ID_STORAGE_KEY = 'tmd_query_id';
    static BEARER_STORAGE_KEY = 'tmd_bearer';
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

    static language = {
        en: {
            download: 'Download', completed: 'Download Completed', started: 'Download started',
            settings: 'Settings', history: 'Download Log',
            empty: 'No history yet.', unknown_date: 'Unknown Date', saved: 'Saved',
            toggle_theme: 'Theme', language: 'Language', load_more: 'Load more',
            theme_auto: 'Auto', theme_light: 'Light', theme_dark: 'Dark',
            toast_open_url: 'Opened media URL. Use system download or long-press to save.',
            redownload_confirm: 'Already in history. Download again?',
            errors: {
                API_ERROR: 'API request failed',
                API_EXPIRED: 'API expired, please refresh the page',
                MEDIA_NOT_FOUND: 'No media found',
                HLS_NOT_SUPPORTED: 'HLS/m3u8 video is not supported yet',
                ERROR: 'Download failed',
                TIMEOUT: 'Download timed out',
                CONVERSION: 'Conversion failed. Try original photos or MP4 for animations.',
                PARTIAL: 'Some files failed to download'
            },
            dialog: {
                title: 'Download Settings', close: 'Close', save_history: 'Remember download history',
                auto_bookmark: 'Auto Bookmark on Download', clear_history: 'Clear All History',
                clear_confirm: 'Clear all download history?', pattern: 'File Name Pattern', preview: 'Preview:',
                photo_format: 'Photo format', original: 'Original', gif_format: 'Animated GIF', index_width: 'Index digits', no_padding: 'No padding',
                empty_pattern: 'Pattern cannot be empty.', reset: '(Reset)', shortcut: 'Keyboard Shortcut:',
                del_confirm: 'Delete this record?', pattern_tags: 'Filename tags',
                history_limit: 'History limit:', download_timeout: 'Download timeout:',
                history_unlimited: 'Unlimited',
                timeout_30s: '30 sec', timeout_45s: '45 sec', timeout_90s: '90 sec',
                pattern_hint: 'Changes auto-save. Advanced: {date-time:YYYYMMDD}, {date-time-local:…}, {full-text:50}',
                tags: {
                    '{user-name}': 'User Name', '{user-id}': 'User ID', '{status-id}': 'Tweet ID',
                    '{date-time}': 'Time (UTC)', '{date-time-local}': 'Time (Local)', '{full-text}': 'Full Text',
                    '{fav-count}': 'Likes', '{file-type}': 'Media Type', '{file-name}': 'Original Filename',
                    '{media-count}': 'Media Count', '{index}': 'Index',
                    '{rt-user-name}': 'RT User Name', '{rt-user-id}': 'RT User ID'
                }
            },
            table: {
                thumb: 'Thumb', user: 'User', type: 'Type', postTime: 'Post Time',
                downTime: 'Download Time', action: 'Action', go: 'Go', del: 'Delete'
            }
        },
        zh: {
            download: '下载', completed: '下载完成', started: '已开始下载',
            settings: '设置', history: '下载记录',
            empty: '暂无记录。', unknown_date: '未知时间', saved: '已保存',
            toggle_theme: '主题', language: '语言', load_more: '加载更多',
            theme_auto: '跟随系统', theme_light: '浅色', theme_dark: '深色',
            toast_open_url: '已打开媒体链接，请用系统下载或长按保存。',
            redownload_confirm: '该内容已在历史记录中，是否重新下载？',
            errors: {
                API_ERROR: '接口请求失败',
                API_EXPIRED: '接口已过期，请刷新页面重试',
                MEDIA_NOT_FOUND: '未找到媒体',
                HLS_NOT_SUPPORTED: '暂不支持 HLS/m3u8 视频流',
                ERROR: '下载失败',
                TIMEOUT: '下载超时',
                CONVERSION: '转码失败，请将图片改为保留原格式，或将动图改为 MP4。',
                PARTIAL: '部分文件下载失败'
            },
            dialog: {
                title: '下载设置', close: '关闭', save_history: '保存下载记录',
                auto_bookmark: '下载时自动加入书签', clear_history: '清除全部记录',
                clear_confirm: '确认要清除下载记录？', pattern: '文件名格式', preview: '预览:',
                photo_format: '图片格式', original: '保留原格式', gif_format: '动图格式', index_width: '序号补零', no_padding: '不补零',
                empty_pattern: '文件名格式不能为空。', reset: '(重置)', shortcut: '快捷键设定:',
                del_confirm: '删除这条记录？', pattern_tags: '插入文件名标签',
                history_limit: '历史保留:', download_timeout: '下载超时:',
                history_unlimited: '不限制',
                timeout_30s: '30秒', timeout_45s: '45秒', timeout_90s: '90秒',
                pattern_hint: '修改自动保存。高级语法: {date-time:YYYYMMDD}、{date-time-local:…}、{full-text:50}',
                tags: {
                    '{user-name}': '用户名称', '{user-id}': '用户账号', '{status-id}': '推文 ID',
                    '{date-time}': '时间 (UTC)', '{date-time-local}': '时间 (本地)', '{full-text}': '推文内文',
                    '{fav-count}': '点赞数', '{file-type}': '媒体类型', '{file-name}': '原始文件名',
                    '{media-count}': '媒体总数', '{index}': '序号',
                    '{rt-user-name}': '转帖者名称', '{rt-user-id}': '转帖者账号'
                }
            },
            table: {
                thumb: '缩图', user: '用户', type: '类型', postTime: '贴文时间',
                downTime: '下载时间', action: '动作', go: '前往', del: '删除'
            }
        }
    };

    static logIconUri = `data:image/svg+xml;charset=utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23999' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'%3E%3C/path%3E%3Cpolyline points='14 2 14 8 20 8'%3E%3C/polyline%3E%3Cline x1='16' y1='13' x2='8' y2='13'%3E%3C/line%3E%3Cline x1='16' y1='17' x2='8' y2='17'%3E%3C/line%3E%3Cpolyline points='10 9 9 9 8 9'%3E%3C/polyline%3E%3C/svg%3E`;

    // 全局 SVG Symbol 定义池：避免页面上几百个按钮重复复制相同 path 节点
    static svgSymbols = `
        <svg id="tmd-svg-defs" width="0" height="0" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;">
            <defs>
                <g id="tmd-sym-download">
                    <path d="M7 11l5 5 5-5M12 4v12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
                </g>
                <g id="tmd-sym-completed">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
                    <polyline points="8 11 11 14 17 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
                </g>
                <g id="tmd-sym-loading">
                    <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2" opacity="0.3"/>
                    <path d="M12 2a10 10 0 0 1 10 10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
                </g>
                <g id="tmd-sym-failed">
                    <circle cx="12" cy="12" r="11" fill="#f33" stroke="currentColor" stroke-width="2" opacity="0.8"/>
                    <path d="M14.5 7.5l-5 9M9.5 7.5l5 9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
                </g>
            </defs>
        </svg>
    `;

    static svgUse = `
        <g class="download"><use href="#tmd-sym-download"/></g>
        <g class="completed"><use href="#tmd-sym-completed"/></g>
        <g class="loading"><use href="#tmd-sym-loading"/></g>
        <g class="failed"><use href="#tmd-sym-failed"/></g>
    `;

    static icon_svg = {
        back: `<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`,
        settings: `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`,
        clear: `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`,
        close: `<svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`,
        sun: `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`,
        moon: `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`,
        auto: `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a10 10 0 0 1 0 20z" fill="currentColor"></path></svg>`
    };

    static getCss() {
        return `
        html.tmd-theme-light {
            --tmd-bg: #FFFFFF; --tmd-surface: #F5F5F5; --tmd-on: #1C1B1F; --tmd-muted: #5F5F5F;
            --tmd-outline: #E6E6E6; --tmd-primary: #1C1B1F; --tmd-on-primary: #FFFFFF;
            --tmd-danger: #B3261E; --tmd-toast-bg: #1C1B1F; --tmd-toast-fg: #F5F5F5;
        }
        html.tmd-theme-dark {
            --tmd-bg: #121212; --tmd-surface: #1C1C1C; --tmd-on: #F5F5F5; --tmd-muted: #A8A8A8;
            --tmd-outline: #3A3A3A; --tmd-primary: #F5F5F5; --tmd-on-primary: #1C1B1F;
            --tmd-danger: #F2B8B5; --tmd-toast-bg: #F5F5F5; --tmd-toast-fg: #1C1B1F;
        }
        .tmd-down {margin-left: 12px; order: 99; position: relative; overflow: visible;}
        .tmd-down:hover > div > div > div > div {color: var(--tmd-on, #1C1B1F);}
        .tmd-down:hover > div > div > div > div > div {background-color: rgba(28, 27, 31, 0.08);}
        .tmd-down:active > div > div > div > div > div {background-color: rgba(28, 27, 31, 0.12);}
        .tmd-down:hover svg {color: var(--tmd-on, #1C1B1F);}
        .tmd-down:hover div:first-child:not(:last-child) {background-color: rgba(28, 27, 31, 0.08);}
        .tmd-down:active div:first-child:not(:last-child) {background-color: rgba(28, 27, 31, 0.12);}
        [id^="urt:photos:"] div[role="listitem"] {position: relative;}
        [id^="urt:photos:"] div[role="listitem"] > .tmd-media {top: 0; z-index: 1; cursor: pointer;}
        .tmd-down.tmd-media,
        .tmd-down.tmd-img {position: absolute; right: 0;}
        .tmd-down.tmd-media > div,
        .tmd-down.tmd-img > div {display: flex; border-radius: 99px; margin: 2px;}
        .tmd-down.tmd-media > div > div,
        .tmd-down.tmd-img > div > div {display: flex; margin: 6px; color: #fff;}
        .tmd-down.tmd-media:hover > div {background-color: rgba(255,255,255, 0.6);}
        .tmd-down.tmd-media:hover > div > div,
        .tmd-down.tmd-img:hover > div > div {color: #1C1B1F;}
        .tmd-down.tmd-media:not(:hover) > div > div,
        .tmd-down.tmd-img:not(:hover) > div > div {filter: drop-shadow(0 0 1px #000);}
        .tmd-down g {display: none;}
        .tmd-down.download g.download, .tmd-down.completed g.completed, .tmd-down.exist g.completed, .tmd-down.loading g.loading, .tmd-down.failed g.failed {display: unset;}
        .tmd-down.exist svg {color: #5F5F5F;}
        .tmd-down.loading svg {animation: tmd-spin 1s linear infinite; color: #5F5F5F;}
        @keyframes tmd-spin {0% {transform: rotate(0deg);} 100% {transform: rotate(360deg);}}
        @keyframes tmd-pop-anim {
            0% { transform: scale(0.8); opacity: 0; }
            100% { transform: scale(1); opacity: 1; }
        }
        @keyframes tmd-ring-anim {
            0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0.9; }
            100% { transform: translate(-50%, -50%) scale(2.1); opacity: 0; }
        }
        .tmd-down.completed svg {
            color: #00A86B;
            animation: tmd-pop-anim 400ms cubic-bezier(0.05, 0.7, 0.1, 1) forwards;
        }
        .tmd-down.completed:hover div:first-child:not(:last-child) { background-color: rgba(0, 168, 107, 0.12); }
        .tmd-down.completed::after {
            content: ''; position: absolute; top: 50%; left: 50%; width: 18px; height: 18px;
            border-radius: 50%; border: 2px solid #00A86B; pointer-events: none; z-index: 2;
            will-change: transform, opacity;
            animation: tmd-ring-anim 450ms cubic-bezier(0.05, 0.7, 0.1, 1) forwards;
        }
        .tmd-down.exist::after { content: none; animation: none; }
        @media (prefers-reduced-motion: reduce) {
            .tmd-down.completed svg, .tmd-down.loading svg { animation: none; }
            .tmd-down.completed::after { display: none; }
        }
        .tmd-down.tmd-img {bottom: 0; display: none !important; z-index: 5;}
        .tmd-down.tmd-img > div {background-color: rgba(255,255,255, 0.6);}
        .tmd-down.tmd-img > div > div {color: #fff !important;}
        .tmd-desktop :hover > .tmd-down.tmd-img,
        .tmd-desktop .tmd-img.loading,
        .tmd-desktop .tmd-img.completed,
        .tmd-desktop .tmd-img.exist,
        .tmd-desktop .tmd-img.failed {display: block !important;}
        .tmd-mobile .tmd-down.tmd-img {display: block !important;}
        .tmd-mobile .tmd-down.tmd-img > div,
        .tmd-mobile .tmd-down.tmd-media > div {min-width: 44px; min-height: 44px; align-items: center; justify-content: center;}
        .tmd-mobile .tmd-down.tmd-img > div {opacity: 1; background-color: rgba(0,0,0,0.55);}
        .tmd-mobile .tmd-down.tmd-img svg {width: 18px !important; height: 18px !important;}
        .tmd-mobile .tmd-down.tmd-img > div > div,
        .tmd-mobile .tmd-down.tmd-media > div > div {margin: 10px;}
        .tmd-toast {
            position: fixed; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom, 0px) + 96px); transform: translateX(-50%);
            background: var(--tmd-toast-bg, #1C1B1F); color: var(--tmd-toast-fg, #F5F5F5);
            padding: 12px 16px; border-radius: 12px;
            z-index: 10002; font-size: 14px; max-width: 90vw; text-align: center;
            pointer-events: none; opacity: 0;
            transition: opacity 200ms cubic-bezier(0.2, 0, 0, 1);
            box-shadow: 0 2px 8px rgba(0,0,0,0.18);
        }
        .tmd-toast.show { opacity: 1; }
        .tmd-modal-wrapper {position: fixed; left: 0; top: 0; width: 100%; height: 100%; background-color: rgba(0,0,0,0.4); z-index: 10000; display: flex; justify-content: center; align-items: center;}
        .tmd-mobile .tmd-modal-wrapper {align-items: flex-end;}
        .tmd-modal-dialog {background-color: var(--tmd-bg, #fff); border-radius: 16px; width: 850px; max-width: 95vw; display: flex; flex-direction: column; color: var(--tmd-on, #1C1B1F); font-family: sans-serif; overflow: hidden; box-shadow: 0 4px 16px rgba(0,0,0,0.18);}
        .tmd-mobile .tmd-modal-dialog {width: 100%; max-width: 100vw; max-height: min(85dvh, 100%); border-radius: 16px 16px 0 0; align-self: flex-end; padding-bottom: env(safe-area-inset-bottom, 0px);}
        .tmd-sheet-handle {display: none;}
        .tmd-mobile .tmd-sheet-handle {display: block; width: 32px; height: 4px; border-radius: 2px; background: var(--tmd-outline, #E6E6E6); margin: 8px auto 0; flex-shrink: 0;}
        .tmd-modal-header {padding: 16px 20px; border-bottom: 1px solid var(--tmd-outline, #E6E6E6); display: flex; justify-content: space-between; align-items: center; background: var(--tmd-surface, #F5F5F5); gap: 12px;}
        .tmd-modal-header-left {display: flex; align-items: center; gap: 10px; min-width: 0;}
        .tmd-modal-title {margin: 0; font-size: 18px; font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;}
        .tmd-modal-actions {display: flex; align-items: center; gap: 12px; flex-shrink: 0;}
        .tmd-icon-btn {cursor: pointer; display: flex; align-items: center; color: var(--tmd-muted, #5F5F5F); background: none; border: none; padding: 0; min-width: 40px; min-height: 40px; justify-content: center; border-radius: 20px;}
        .tmd-icon-btn:hover {color: var(--tmd-on, #1C1B1F); background: rgba(28,27,31,0.08);}
        .tmd-icon-btn.danger {color: var(--tmd-danger, #B3261E);}
        .tmd-modal-content, .tmd-modal-settings {overflow-y: auto; max-height: 60vh;}
        .tmd-mobile .tmd-modal-content, .tmd-mobile .tmd-modal-settings {max-height: 60dvh;}
        .tmd-modal-content {padding: 0;}
        .tmd-modal-settings {padding: 20px;}
        .tmd-empty-text {text-align: center; color: var(--tmd-muted, #5F5F5F); margin: 20px 0; padding: 20px;}
        .tmd-modal-content::-webkit-scrollbar, .tmd-table-wrapper::-webkit-scrollbar {width: 8px; height: 8px;}
        .tmd-modal-content::-webkit-scrollbar-track, .tmd-table-wrapper::-webkit-scrollbar-track {background: var(--tmd-bg, #fff); border-radius: 4px;}
        .tmd-modal-content::-webkit-scrollbar-thumb, .tmd-table-wrapper::-webkit-scrollbar-thumb {background: var(--tmd-outline, #E6E6E6); border-radius: 4px;}
        select.tmd-lang-select { background: var(--tmd-bg, #fff); color: var(--tmd-on, #1C1B1F); border: 1px solid var(--tmd-outline, #E6E6E6); border-radius: 8px; padding: 6px 8px; font-size: 13px; outline: none; cursor: pointer; font-weight: bold; min-height: 40px; }
        .tmd-mobile select.tmd-lang-select, .tmd-mobile .tmd-option-select, .tmd-mobile .tmd-textarea {font-size: 16px;}
        .tmd-history-btn {position: fixed; left: 16px; bottom: 24px; color: var(--tmd-on, #1C1B1F); background: var(--tmd-bg, #fff); border: 1px solid var(--tmd-outline, #E6E6E6); border-radius: 16px; padding: 4px; display: flex; align-items: center; cursor: pointer; z-index: 9999; box-shadow: 0 2px 8px rgba(0,0,0,0.16); font: inherit; appearance: none; -webkit-appearance: none;}
        .tmd-history-btn.tmd-fab-hidden {display: none !important;}
        .tmd-fab-icon {width: 32px; height: 16px; margin: 0 8px; flex-shrink: 0; background-position: center; background-repeat: no-repeat; background-size: contain; background-image:url("${Config.logIconUri}");}
        .tmd-mobile .tmd-history-btn {position: fixed; left: auto; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom, 0px) + 104px); width: 48px; height: 48px; min-width: 48px; min-height: 48px; border-radius: 50%; padding: 0; justify-content: center; touch-action: none;}
        .tmd-mobile .tmd-fab-icon {margin: 0; width: 22px; height: 22px;}
        .tmd-history-btn:hover {background: var(--tmd-surface, #F5F5F5);}
        .tmd-table-wrapper { width: 100%; overflow-x: auto; }
        .tmd-table { width: 100%; min-width: 680px; table-layout: fixed; border-collapse: collapse; text-align: left; font-size: 13px; font-family: sans-serif; white-space: nowrap; }
        .tmd-table th, .tmd-table td { border-bottom: 1px solid var(--tmd-outline, #E6E6E6); vertical-align: middle; padding: 10px 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tmd-table th { background: var(--tmd-surface, #F5F5F5); color: var(--tmd-muted, #5F5F5F); position: sticky; top: 0; z-index: 10; font-weight: bold; }
        .tmd-table th:nth-child(1) { width: 72px; }
        .tmd-table th:nth-child(2) { width: 160px; }
        .tmd-table th:nth-child(3) { width: 80px; }
        .tmd-table th:nth-child(4) { width: 135px; }
        .tmd-table th:nth-child(5) { width: 135px; }
        .tmd-table th:nth-child(6) { width: 145px; }
        .tmd-table td:last-child { overflow: visible; }
        .tmd-table tbody tr:hover { background: var(--tmd-surface, #F5F5F5); }
        .tmd-thumb { width: 44px; height: 44px; object-fit: cover; border-radius: 8px; background: var(--tmd-surface, #F5F5F5); display: block; }
        .tmd-action-btn { background: var(--tmd-surface, #F5F5F5); border: 1px solid var(--tmd-outline, #E6E6E6); padding: 8px 14px; border-radius: 20px; cursor: pointer; color: var(--tmd-on, #1C1B1F); font-size: 12px; margin-right: 6px; font-weight: bold; min-height: 40px; }
        .tmd-action-btn:hover { filter: brightness(0.96); }
        .tmd-action-btn.del { color: var(--tmd-danger, #B3261E); background: transparent; }
        .tmd-action-btn.del:hover { background: rgba(179, 38, 30, 0.08); }
        .tmd-card-list { display: flex; flex-direction: column; }
        .tmd-card { display: flex; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--tmd-outline, #E6E6E6); align-items: center; cursor: pointer; }
        .tmd-card-body { flex: 1; min-width: 0; }
        .tmd-card-user { font-weight: bold; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tmd-card-meta { font-size: 12px; color: var(--tmd-muted, #5F5F5F); margin-top: 4px; }
        .tmd-card-actions { display: flex; flex-direction: column; gap: 6px; }
        .tmd-card-actions .tmd-action-btn { margin-right: 0; min-height: 40px; }
        .tmd-load-more { display: none; width: calc(100% - 32px); margin: 12px 16px 16px; min-height: 40px; border: 1px solid var(--tmd-outline, #E6E6E6); border-radius: 12px; background: var(--tmd-surface, #F5F5F5); color: var(--tmd-on, #1C1B1F); font-weight: bold; font-size: 14px; cursor: pointer; }
        .tmd-checkbox-label {display: flex; align-items: center; margin-bottom: 20px; cursor: pointer; font-size: 15px;}
        .tmd-checkbox-label input {margin-right: 10px; cursor: pointer; width: 18px; height: 18px;}
        .tmd-pattern-header {display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 8px;}
        .tmd-pattern-header.tmd-settings-top {align-items: center;}
        .tmd-pattern-header.tmd-pattern-block {margin-top: 20px;}
        .tmd-mobile .tmd-pattern-header {flex-direction: column; align-items: stretch; gap: 12px;}
        .tmd-pattern-label {font-weight: bold; font-size: 15px;}
        .tmd-preview-label {margin-top: 15px;}
        .tmd-checkbox-col {display: flex; flex-direction: column; gap: 10px;}
        .tmd-checkbox-col .tmd-checkbox-label {margin-bottom: 0;}
        .tmd-shortcut-row {margin-bottom: 0;}
        .tmd-btn-reset {cursor: pointer; color: var(--tmd-on, #1C1B1F); font-size: 13px; border: none; background: none; padding: 0; text-decoration: underline;}
        .tmd-textarea {width: 100%; height: 80px; box-sizing: border-box; padding: 10px; border: 1px solid var(--tmd-outline, #E6E6E6); border-radius: 12px; font-family: monospace; resize: vertical; font-size: 14px; color: var(--tmd-on, #1C1B1F); background-color: var(--tmd-bg, #fff);}
        .tmd-textarea.tmd-shortcut-input {width: 50px; height: 40px; padding: 4px; text-align: center; margin-left: 10px; font-weight: bold; text-transform: uppercase; display: inline-block;}
        .tmd-textarea:focus {outline: none; border-color: var(--tmd-on, #1C1B1F);}
        .tmd-preview-box {margin-top: 10px; padding: 12px; background: var(--tmd-surface, #F5F5F5); border: 1px solid var(--tmd-outline, #E6E6E6); border-radius: 12px; font-family: monospace; font-size: 13px; color: var(--tmd-on, #1C1B1F); word-break: break-all;}
        .tmd-preview-error {color: var(--tmd-danger, #B3261E); font-size: 13px; margin-top: 8px; display: none;}
        .tmd-btn-save {margin-top: 20px; padding: 10px 24px; background: var(--tmd-primary, #1C1B1F); color: var(--tmd-on-primary, #fff); border: none; border-radius: 20px; cursor: pointer; font-weight: bold; font-size: 15px; display: block; margin-left: auto; text-align: center; min-height: 40px;}
        .tmd-mobile .tmd-btn-save {position: sticky; bottom: 0; width: 100%; margin: 12px 0 0; border-radius: 12px; z-index: 2;}
        .tmd-tag-details {margin-top: 8px;}
        .tmd-tag-details > summary {cursor: pointer; font-size: 14px; font-weight: bold; padding: 8px 0;}
        .tmd-btn-save:hover:not(:disabled) {opacity: 0.9;}
        .tmd-btn-save:disabled {opacity: 0.4; cursor: not-allowed;}
        .tmd-available-tag { background: var(--tmd-surface, #F5F5F5); color: var(--tmd-on, #1C1B1F); border: 1px solid var(--tmd-outline, #E6E6E6); padding: 8px 12px; border-radius: 8px; font-size: 13px; font-weight: bold; cursor: pointer; user-select: none; }
        .tmd-available-tag:hover { background: var(--tmd-outline, #E6E6E6); }
        .tmd-tag-container { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
        .tmd-extra-options { display: flex; flex-direction: column; gap: 12px; margin-top: 20px; }
        .tmd-option-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .tmd-option-row .tmd-pattern-label { margin: 0; }
        .tmd-option-select { background: var(--tmd-bg, #fff); color: var(--tmd-on, #1C1B1F); border: 1px solid var(--tmd-outline, #E6E6E6); border-radius: 8px; padding: 8px 10px; font-size: 13px; outline: none; cursor: pointer; font-weight: bold; min-width: 120px; min-height: 40px; }
        .tmd-pattern-hint { margin-top: 8px; font-size: 12px; color: var(--tmd-muted, #5F5F5F); line-height: 1.4; }
        .tmd-btn-clear-history { margin-top: 8px; padding: 10px 16px; background: transparent; color: var(--tmd-danger, #B3261E); border: 1px solid var(--tmd-outline, #E6E6E6); border-radius: 20px; cursor: pointer; font-weight: bold; font-size: 14px; min-height: 40px; }
        `;
    }
}

class EnvDetect {
    static detect() {
        const ua = (navigator.userAgent || '').toLowerCase();
        const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
        const isMobile = coarse || /android|iphone|ipad|ipod|mobile|via/.test(ua);
        const hasGMDownload = typeof GM_download === 'function' || (typeof GM !== 'undefined' && typeof GM.download === 'function');
        return { isMobile, hasGMDownload, maxThread: isMobile ? 1 : 2 };
    }
}

class StorageCompat {
    static PREFIX = 'tmd_ls_';

    static async getVal(key, defaultValue) {
        try {
            if (typeof GM !== 'undefined' && typeof GM.getValue === 'function') {
                return await GM.getValue(key, defaultValue);
            }
            if (typeof GM_getValue === 'function') {
                const v = GM_getValue(key, defaultValue);
                return v && typeof v.then === 'function' ? await v : v;
            }
        } catch (e) {
            /* fall through */
        }
        try {
            const raw = localStorage.getItem(StorageCompat.PREFIX + key);
            return raw == null ? defaultValue : JSON.parse(raw);
        } catch (e) {
            return defaultValue;
        }
    }

    static async setVal(key, value) {
        try {
            if (typeof GM !== 'undefined' && typeof GM.setValue === 'function') {
                await GM.setValue(key, value);
                return;
            }
            if (typeof GM_setValue === 'function') {
                const r = GM_setValue(key, value);
                if (r && typeof r.then === 'function') await r;
                return;
            }
        } catch (e) {
            /* fall through */
        }
        try {
            localStorage.setItem(StorageCompat.PREFIX + key, JSON.stringify(value));
        } catch (e) {
            /* ignore quota */
        }
    }
}

class Utils {
    static async convertPhoto(source, format) {
        const mime = Config.photoMime[format];
        const bytes = new Uint8Array(await source.slice(0, 12).arrayBuffer());
        const header = String.fromCharCode(...bytes);
        const sameFormat = (format === 'jpg' && header.startsWith('\xff\xd8\xff'))
        || (format === 'png' && header.startsWith('\x89PNG\r\n\x1a\n'))
        || (format === 'webp' && header.startsWith('RIFF') && header.slice(8) === 'WEBP');
        if (sameFormat) return source.slice(0, source.size, mime);

        const bitmap = await createImageBitmap(source);
        const canvas = document.createElement('canvas');
        try {
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext('2d');
            if (format === 'jpg') {
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            ctx.drawImage(bitmap, 0, 0);
            const result = await new Promise(resolve => canvas.toBlob(resolve, mime, 0.92));
            if (result?.type !== mime) throw new Error('Unable to encode ' + format.toUpperCase());
            return result;
        } finally {
            bitmap.close();
            canvas.width = canvas.height = 0;
        }
    }
    static getCookie() {
        const cookies = {};
        const raw = document.cookie || '';
        for (const n of raw.split(';')) {
            const i = n.indexOf('=');
            if (i < 0) continue;
            const key = n.slice(0, i).trim();
            if (key === 'ct0' || key === 'gt' || key === 'lang') {
                cookies[key] = n.slice(i + 1).trim();
            }
        }
        return cookies;
    }

    static formatDate(i, o, tz) {
        const d = new Date(i);
        if (Number.isNaN(d.getTime())) return '';
        if (tz) d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        const year = String(d.getUTCFullYear());
        const v = {
            YYYY: year, YY: year.slice(-2),
            MM: d.getUTCMonth() + 1, MMM: Config.MONTHS[d.getUTCMonth()], DD: d.getUTCDate(),
            hh: d.getUTCHours(), mm: d.getUTCMinutes(), ss: d.getUTCSeconds(),
            h2: d.getUTCHours() % 12, ap: d.getUTCHours() < 12 ? 'AM' : 'PM'
        };
        return o.replace(Config.DATE_TOKEN_RE, n => ('0' + v[n]).slice(-n.length));
    }

    static resolveLangCode(raw) {
        if (!raw) return 'en';
        const lang = String(raw).toLowerCase().replace('_', '-');
        return (lang === 'zh' || lang.startsWith('zh-')) ? 'zh' : 'en';
    }

    static sanitizeFilenamePart(text) {
        return String(text || '').replace(Config.INVALID_CHARS_RE, v => {
            const rep = Config.INVALID_CHARS[v];
            return rep !== undefined ? rep : '';
        });
    }

    static resolvePatternMeta(pattern) {
        const out = String(pattern || '').split('\n').join('');
        const dtMatch = out.match(/{date-time(?:-local)?:([^{}]+)}/);
        const datetime = dtMatch
            ? dtMatch[1].replace(Config.INVALID_DATE_CHARS_RE, v => Config.INVALID_CHARS[v] || '')
            : 'YYYYMMDD-hhmmss';
        const textMatch = out.match(/{full-text:(\d+)}/);
        const textLength = textMatch ? parseInt(textMatch[1], 10) : 999;

        const usedTags = new Set();
        out.replace(Config.TAG_RE, (_, name) => {
            usedTags.add(name);
            return '';
        });

        return { out, datetime, textLength, usedTags };
    }

    static buildFilename(pattern, info, { indexSuffix = '', literalExt = null } = {}) {
        const extPart = literalExt != null ? ('.' + literalExt) : '.{file-ext}';
        return (pattern.replace(/\.?{file-ext}/, '') + indexSuffix + extPart)
            .replace(Config.TAG_RE, (_, name) => info[name] != null ? info[name] : '');
    }

    static compactThumb(url) {
        if (!url) return '';
        const s = String(url);
        if (s.startsWith(Config.THUMB_PREFIX)) {
            return s.slice(Config.THUMB_PREFIX.length);
        }
        return s;
    }

    static expandThumb(raw) {
        if (!raw) return '';
        if (/^https?:\/\//i.test(raw)) return raw;
        return Config.THUMB_PREFIX + raw;
    }

    static splitFileAndExt(mediaUrl, fallbackExt) {
        const seg = String(mediaUrl || '').split('/').pop().split(/[:?]/)[0];
        const dot = seg.lastIndexOf('.');
        if (dot > 0 && dot < seg.length - 1) {
            return { file: seg, fileName: seg.slice(0, dot), fileExt: seg.slice(dot + 1) };
        }
        return { file: seg, fileName: seg || 'media', fileExt: fallbackExt };
    }

    static $el(parent, tag, className, text, html) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (html != null) el.innerHTML = html;
        else if (text != null) el.textContent = text;
        if (parent) parent.appendChild(el);
        return el;
    }

    static injectStyle(css) {
        if (typeof GM_addStyle === 'function') {
            GM_addStyle(css);
        } else {
            const style = document.createElement('style');
            style.textContent = css;
            (document.head || document.documentElement).appendChild(style);
        }
    }

    static showToast(msg, ms = 2800) {
        if (!document.body) return;
        let toast = document.querySelector('.tmd-toast');
        if (!toast) toast = Utils.$el(document.body, 'div', 'tmd-toast');
        toast.textContent = msg;
        toast.classList.add('show');
        clearTimeout(toast._tmdTimer);
        toast._tmdTimer = setTimeout(() => toast.classList.remove('show'), ms);
    }

    static debounce(fn, delay = 300) {
        let timer = 0;
        const debounced = (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), delay);
        };
        debounced.cancel = () => clearTimeout(timer);
        return debounced;
    }
}

class StorageManager {
    static SETTING_FIELDS = {
        save_history: 'saveHistoryFlag',
        auto_bookmark: 'autoBookmarkFlag',
        filename: 'filenamePattern',
        photo_format: 'photoFormat',
        gif_format: 'gifFormat',
        index_width: 'indexWidth',
        shortcut_key: 'shortcutKey',
        tmd_theme: 'theme',
        tmd_lang: 'lang',
        tmd_fab_pos: 'fabPos',
        history_limit: 'historyLimit',
        download_timeout: 'downloadTimeoutMs',
        [Config.QUERY_ID_STORAGE_KEY]: 'queryId',
        [Config.BEARER_STORAGE_KEY]: 'bearer',
        [Config.FEATURES_STORAGE_KEY]: 'features'
    };

    static PHOTO_FORMATS = ['original', ...Object.keys(Config.photoMime)];
    static GIF_FORMATS = ['gif', 'mp4'];
    static INDEX_WIDTHS = [0, 2, 3, 4, 5, 6, 7, 8];

    formatIndex(index) {
        return String(index).padStart(this.indexWidth, '0');
    }

    static HISTORY_LIMIT_OPTIONS = [100, 500, 1000, 0];
    static TIMEOUT_OPTIONS = [30000, 45000, 90000];

    constructor() {
        this.history = [];
        this.historyIds = new Set();
        this.saveHistoryFlag = true;
        this.autoBookmarkFlag = false;
        this.filenamePattern = Config.defaultFilename;
        this.photoFormat = 'original';
        this.gifFormat = 'gif';
        this.indexWidth = 0;
        this.shortcutKey = 'D';
        this.theme = 'auto';
        this.lang = 'auto';
        this.historyLimit = Config.HISTORY_LIMIT;
        this.downloadTimeoutMs = Config.DOWNLOAD_TIMEOUT_MS;
        this.fabPos = null;
        this.queryId = Config.DEFAULT_QUERY_ID;
        this.bearer = Config.AUTH_TOKEN;
        this.features = null;
        this._saveHistoryTimer = 0;
        this._historyDirty = false;
    }

    _syncHistoryIds() {
        this.historyIds = new Set();
        for (const item of this.history) {
            if (item && item.id) this.historyIds.add(item.id);
        }
    }

    static pickOption(value, options, fallback) {
        const n = Number(value);
        return options.includes(n) ? n : fallback;
    }

    async init() {
        const [
            rawHistory,
            saveHistoryFlag,
            autoBookmarkFlag,
            filenamePattern,
            photoFormat, gifFormat, indexWidth,
            shortcutKey,
            theme,
            storedLang,
            historyLimit,
            downloadTimeoutMs,
            fabPos,
            queryId,
            bearer,
            features
        ] = await Promise.all([
            StorageCompat.getVal('download_history', []),
            StorageCompat.getVal('save_history', true),
            StorageCompat.getVal('auto_bookmark', false),
            StorageCompat.getVal('filename', Config.defaultFilename),
            StorageCompat.getVal('photo_format', 'original'),
            StorageCompat.getVal('gif_format', 'gif'),
            StorageCompat.getVal('index_width', 0),
            StorageCompat.getVal('shortcut_key', 'D'),
            StorageCompat.getVal('tmd_theme', 'auto'),
            StorageCompat.getVal('tmd_lang', 'auto'),
            StorageCompat.getVal('history_limit', Config.HISTORY_LIMIT),
            StorageCompat.getVal('download_timeout', Config.DOWNLOAD_TIMEOUT_MS),
            StorageCompat.getVal('tmd_fab_pos', null),
            StorageCompat.getVal(Config.QUERY_ID_STORAGE_KEY, Config.DEFAULT_QUERY_ID),
            StorageCompat.getVal(Config.BEARER_STORAGE_KEY, Config.AUTH_TOKEN),
            StorageCompat.getVal(Config.FEATURES_STORAGE_KEY, null)
        ]);

        this.history = (Array.isArray(rawHistory) ? rawHistory : []).map(item =>
            typeof item === 'string' ? { id: item, time: null } : item
        );
        this._syncHistoryIds();
        this.saveHistoryFlag = saveHistoryFlag;
        this.autoBookmarkFlag = autoBookmarkFlag;
        this.filenamePattern = filenamePattern || Config.defaultFilename;
        this.photoFormat = StorageManager.PHOTO_FORMATS.includes(photoFormat) ? photoFormat : 'original';
        this.gifFormat = StorageManager.GIF_FORMATS.includes(gifFormat) ? gifFormat : 'gif';
        this.indexWidth = StorageManager.pickOption(indexWidth, StorageManager.INDEX_WIDTHS, 0);
        this.shortcutKey = shortcutKey || 'D';
        this.theme = (theme === 'light' || theme === 'dark' || theme === 'auto') ? theme : 'auto';
        this.lang = (storedLang === 'auto' || storedLang === 'en' || storedLang === 'zh') ? storedLang : 'auto';
        this.historyLimit = StorageManager.pickOption(historyLimit, StorageManager.HISTORY_LIMIT_OPTIONS, Config.HISTORY_LIMIT);
        this.downloadTimeoutMs = StorageManager.pickOption(downloadTimeoutMs, StorageManager.TIMEOUT_OPTIONS, Config.DOWNLOAD_TIMEOUT_MS);
        this.fabPos = (fabPos && typeof fabPos.x === 'number' && typeof fabPos.y === 'number') ? fabPos : null;
        this.queryId = queryId || Config.DEFAULT_QUERY_ID;
        this.bearer = bearer || Config.AUTH_TOKEN;
        this.features = (typeof features === 'string' && features.startsWith('{')) ? features : null;

        // 页面隐藏或卸载时确保防抖中的历史记录及时落盘
        const flush = () => this.flushHistory();
        window.addEventListener('pagehide', flush);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') flush();
        });
    }

    async setSetting(key, value) {
        let next = value;
        if (key === 'history_limit') next = StorageManager.pickOption(value, StorageManager.HISTORY_LIMIT_OPTIONS, Config.HISTORY_LIMIT);
        else if (key === 'download_timeout') next = StorageManager.pickOption(value, StorageManager.TIMEOUT_OPTIONS, Config.DOWNLOAD_TIMEOUT_MS);
        else if (key === 'index_width') next = StorageManager.pickOption(value, StorageManager.INDEX_WIDTHS, 0);
        else if (key === 'photo_format' && !StorageManager.PHOTO_FORMATS.includes(value)) next = 'original';
        else if (key === 'gif_format' && !StorageManager.GIF_FORMATS.includes(value)) next = 'gif';
        const field = StorageManager.SETTING_FIELDS[key];
        // 脏检查：值未变化时直接跳过异步磁盘 I/O
        if (field && this[field] === next) return;
        if (field) this[field] = next;
        await StorageCompat.setVal(key, next);
    }

    _scheduleHistorySave() {
        this._historyDirty = true;
        clearTimeout(this._saveHistoryTimer);
        this._saveHistoryTimer = setTimeout(() => this.flushHistory(), 400);
    }

    async flushHistory() {
        if (!this._historyDirty) return;
        this._historyDirty = false;
        clearTimeout(this._saveHistoryTimer);
        await StorageCompat.setVal('download_history', this.history);
    }

    static historyKey(statusId, index = null) {
        return index ? `${statusId}:${index}` : String(statusId);
    }

    static baseStatusId(historyId) {
        return String(historyId || '').split(':')[0];
    }

    isDownloaded(statusId, index = null) {
        if (!statusId) return false;
        // 若整推已下载，单张也视作已下载；单张已下载则不锁死整推
        if (this.historyIds.has(String(statusId))) return true;
        if (index != null) return this.historyIds.has(StorageManager.historyKey(statusId, index));
        return false;
    }

    addHistory(infoObj) {
        if (!infoObj.id || this.historyIds.has(infoObj.id)) return;
        const entry = {
            id: infoObj.id,
            user: infoObj.user || '',
            type: infoObj.type || 'photo',
            postTime: infoObj.postTime || null,
            time: Date.now(),
            thumb: Utils.compactThumb(infoObj.thumb || '')
        };
        this.history.push(entry);
        this.historyIds.add(entry.id);
        const limit = this.historyLimit;
        if (limit > 0 && this.history.length > limit) {
            this.history = this.history.slice(-limit);
            this._syncHistoryIds();
        }
        this._scheduleHistorySave();
    }

    async clearHistory() {
        this.history = [];
        this.historyIds = new Set();
        this._historyDirty = false;
        clearTimeout(this._saveHistoryTimer);
        await StorageCompat.setVal('download_history', []);
    }

    async removeHistory(id) {
        this.history = this.history.filter(item => item.id !== id);
        this.historyIds.delete(id);
        this._historyDirty = false;
        clearTimeout(this._saveHistoryTimer);
        await StorageCompat.setVal('download_history', this.history);
    }
}

class TweetUnwrapper {
    static unwrap(result) {
        if (!result) return null;
        let node = result;
        if (node.__typename === 'TweetWithVisibilityResults' && node.tweet) {
            node = node.tweet;
        }
        if (node.tweet) node = node.tweet;

        const rt = node.legacy?.retweeted_status_result?.result
            || node.retweeted_status_result?.result;
        if (rt) {
            const unwrappedRt = TweetUnwrapper.unwrap(rt);
            if (unwrappedRt) return unwrappedRt;
        }
        return node;
    }

    static getFullText(tweet) {
        const note = tweet?.note_tweet?.note_tweet_results?.result?.text
            || tweet?.note_tweet?.note_tweet_results?.result?.richtext?.text;
        if (note) return note;
        return tweet?.legacy?.full_text || tweet?.full_text || '';
    }

    static getMedias(tweet) {
        const legacy = tweet?.legacy || {};
        const medias = legacy.extended_entities?.media || legacy.entities?.media || [];
        if (medias.length) return medias;

        const quoted = tweet?.quoted_status_result?.result;
        if (quoted) {
            const q = TweetUnwrapper.unwrap(quoted);
            const ql = q?.legacy || {};
            return ql.extended_entities?.media || ql.entities?.media || [];
        }
        return [];
    }

    static pickMediaUrl(media) {
        if (!media) return null;
        if (media.type === 'photo') {
            const base = media.media_url_https || media.media_url;
            if (!base) return null;
            const hasQuery = base.includes('?');
            const primary = hasQuery
                ? base.replace(/([?&])name=[^&]+/, '$1name=orig')
                : (base.includes(':') ? base : (base + ':orig'));
            const large = hasQuery
                ? base.replace(/([?&])name=[^&]+/, '$1name=large')
                : (base.includes(':') ? base.replace(Config.MEDIA_SIZE_RE, ':large') : (base + ':large'));
            const bare = hasQuery ? base.replace(/([?&])name=[^&]+/, '$1name=medium') : base.replace(Config.MEDIA_SIZE_RE, '');
            const fallbacks = [large, bare].filter((u, i, arr) => u && arr.indexOf(u) === i && u !== primary);
            return { primary, fallbacks };
        }

        const variants = media.video_info?.variants || [];
        const mp4 = variants.filter(n => n.content_type === 'video/mp4' && n.url);
        if (mp4.length) {
            const best = mp4.reduce((a, b) => (a.bitrate || 0) >= (b.bitrate || 0) ? a : b);
            return { primary: best.url, fallbacks: [], isVideo: true };
        }
        const any = variants.find(n => n.url);
        if (any) return { primary: any.url, fallbacks: [], isVideo: true, maybeHls: /m3u8/i.test(any.url) };
        return null;
    }
}

// 轻量 LRU 推文被动缓存：从页面自身 GraphQL 响应中零成本收集数据，避免重复请求
class TweetCache {
    static map = new Map();

    static set(id, tweetObj) {
        if (!id || !tweetObj || !tweetObj.legacy) return;
        const key = String(id);
        if (TweetCache.map.has(key)) TweetCache.map.delete(key);
        TweetCache.map.set(key, tweetObj);
        if (TweetCache.map.size > Config.CACHE_MAX_SIZE) {
            const oldest = TweetCache.map.keys().next().value;
            TweetCache.map.delete(oldest);
        }
    }

    static get(id) {
        const key = String(id);
        const val = TweetCache.map.get(key);
        if (!val) return null;
        // LRU 刷新
        TweetCache.map.delete(key);
        TweetCache.map.set(key, val);
        return val;
    }

    static harvest(root) {
        if (!root || typeof root !== 'object') return;
        const stack = [root];
        let visited = 0;
        while (stack.length > 0 && visited < 4000) {
            const node = stack.pop();
            visited++;
            if (!node || typeof node !== 'object') continue;

            if (Array.isArray(node)) {
                for (let i = 0; i < node.length; i++) {
                    const child = node[i];
                    if (child && typeof child === 'object') stack.push(child);
                }
                continue;
            }

            // 识别 Tweet 节点（兼容 TweetWithVisibilityResults 等包装）
            if (node.rest_id && node.legacy && typeof node.legacy === 'object' && node.legacy.created_at) {
                TweetCache.set(node.rest_id, node);
            } else if (node.__typename === 'TweetWithVisibilityResults' && node.tweet?.rest_id && node.tweet?.legacy) {
                TweetCache.set(node.tweet.rest_id, node.tweet);
            }

            const keys = Object.keys(node);
            for (let i = 0; i < keys.length; i++) {
                const k = keys[i];
                if (k === 'legacy' || k === 'note_tweet' || k === 'video_info' || k === 'sizes') continue;
                const child = node[k];
                if (child && typeof child === 'object') stack.push(child);
            }
        }
    }
}

class QueryIdResolver {
    static interceptedId = null;
    static interceptedBearer = null;
    static interceptedFeatures = null;
    static hookInstalled = false;

    static matchTweetResultQueryId(url) {
        const m = String(url || '').match(Config.GRAPHQL_QID_RE);
        return m ? m[1] : null;
    }

    static captureFeaturesFromUrl(url) {
        try {
            const idx = String(url || '').indexOf('features=');
            if (idx < 0) return;
            const parsed = new URL(url, location.origin);
            const raw = parsed.searchParams.get('features');
            if (raw && raw.startsWith('{') && raw.length > 20) {
                QueryIdResolver.interceptedFeatures = raw;
            }
        } catch (e) {
            /* ignore */
        }
    }

    static captureRequest(url, headers) {
        try {
            const id = QueryIdResolver.matchTweetResultQueryId(url);
            if (id) {
                QueryIdResolver.interceptedId = id;
                QueryIdResolver.captureFeaturesFromUrl(url);
            } else if (Config.GRAPHQL_ANY_RE.test(String(url || ''))) {
                QueryIdResolver.captureFeaturesFromUrl(url);
            }
            if (headers) {
                const auth = typeof headers.get === 'function'
                    ? headers.get('authorization')
                    : (headers.authorization || headers.Authorization);
                if (auth && /^Bearer\s+/i.test(auth)) {
                    QueryIdResolver.interceptedBearer = auth;
                }
            }
        } catch (e) {
            /* ignore */
        }
    }

    static installNetworkHook() {
        if (QueryIdResolver.hookInstalled) return;
        QueryIdResolver.hookInstalled = true;

        // 拦截 fetch：修复原版漏调 capture 的 Bug，同时被动缓存响应 JSON
        try {
            const origFetch = PAGE_WIN.fetch;
            if (typeof origFetch === 'function') {
                PAGE_WIN.fetch = function (input, init) {
                    const url = typeof input === 'string' ? input : (input && input.url);
                    const headers = (init && init.headers) || (input && input.headers);
                    QueryIdResolver.captureRequest(url, headers);
                    const promise = origFetch.apply(this, arguments);
                    if (url && Config.GRAPHQL_ANY_RE.test(String(url))) {
                        promise.then(res => {
                            if (!res || !res.ok || typeof res.clone !== 'function') return;
                            res.clone().json().then(data => TweetCache.harvest(data)).catch(() => {});
                        }).catch(() => {});
                    }
                    return promise;
                };
            }
        } catch (e) {
            /* ignore */
        }

        // 拦截 XMLHttpRequest
        try {
            const OrigXHR = PAGE_WIN.XMLHttpRequest;
            if (OrigXHR && OrigXHR.prototype) {
                const origOpen = OrigXHR.prototype.open;
                const origSetHeader = OrigXHR.prototype.setRequestHeader;
                const origSend = OrigXHR.prototype.send;

                OrigXHR.prototype.open = function (method, url) {
                    this._tmdUrl = url;
                    return origOpen.apply(this, arguments);
                };
                OrigXHR.prototype.setRequestHeader = function (name, value) {
                    if (String(name).toLowerCase() === 'authorization' && /^Bearer\s+/i.test(value)) {
                        QueryIdResolver.interceptedBearer = value;
                    }
                    return origSetHeader.apply(this, arguments);
                };
                OrigXHR.prototype.send = function () {
                    const url = this._tmdUrl;
                    if (url) {
                        QueryIdResolver.captureRequest(url, null);
                        if (Config.GRAPHQL_ANY_RE.test(String(url))) {
                            this.addEventListener('load', () => {
                                try {
                                    if (this.status >= 200 && this.status < 300 && this.responseText) {
                                        TweetCache.harvest(JSON.parse(this.responseText));
                                    }
                                } catch (e) {
                                    /* ignore */
                                }
                            }, { once: true });
                        }
                    }
                    return origSend.apply(this, arguments);
                };
            }
        } catch (e) {
            /* ignore */
        }
    }

    static fromPerformance() {
        try {
            const entries = performance.getEntriesByType('resource') || [];
            for (let i = entries.length - 1; i >= 0; i--) {
                const name = entries[i].name || '';
                const id = QueryIdResolver.matchTweetResultQueryId(name);
                if (id) {
                    QueryIdResolver.captureFeaturesFromUrl(name);
                    return id;
                }
            }
        } catch (e) {
            /* ignore */
        }
        return null;
    }

    static async fromMainBundle() {
        try {
            const scripts = Array.from(document.querySelectorAll('script[src*="responsive-web"]'));
            const candidates = scripts
                .map(s => s.src)
                .filter(src => /main\.[^/]+\.js/.test(src) || /main\.js/.test(src));
            for (const src of candidates.slice(0, 3)) {
                try {
                    const res = await fetch(src);
                    if (!res.ok) continue;
                    const text = await res.text();
                    const re = /queryId:"([A-Za-z0-9_-]+)",operationName:"TweetResultByRestId"|operationName:"TweetResultByRestId"[^}]*queryId:"([A-Za-z0-9_-]+)"/g;
                    const match = re.exec(text);
                    if (match) return match[1] || match[2];
                    const alt = text.match(/TweetResultByRestId.{0,80}?([A-Za-z0-9_-]{20,22})/);
                    if (alt) return alt[1];
                } catch (e) {
                    /* next */
                }
            }
        } catch (e) {
            /* ignore */
        }
        return null;
    }

    static async resolve(storage, forceRefresh = false) {
        if (!forceRefresh) {
            if (QueryIdResolver.interceptedId) return QueryIdResolver.interceptedId;
            const perf = QueryIdResolver.fromPerformance();
            if (perf) {
                QueryIdResolver.interceptedId = perf;
                if (storage) await storage.setSetting(Config.QUERY_ID_STORAGE_KEY, perf);
                return perf;
            }
            if (storage && storage.queryId) return storage.queryId;
        }

        const fromBundle = await QueryIdResolver.fromMainBundle();
        if (fromBundle) {
            QueryIdResolver.interceptedId = fromBundle;
            if (storage) await storage.setSetting(Config.QUERY_ID_STORAGE_KEY, fromBundle);
            return fromBundle;
        }

        return QueryIdResolver.interceptedId || (storage && storage.queryId) || Config.DEFAULT_QUERY_ID;
    }

    static resolveBearer(storage) {
        return QueryIdResolver.interceptedBearer || (storage && storage.bearer) || Config.AUTH_TOKEN;
    }

    static resolveFeatures(storage) {
        return QueryIdResolver.interceptedFeatures
            || (storage && storage.features)
            || TwitterAPI.DEFAULT_FEATURES_QS;
    }
}

class TwitterAPI {
    static DEFAULT_FEATURES_QS = JSON.stringify(Config.DEFAULT_FEATURES);

    static async fetchTweetJson(status_id, storage, forceRefresh = false) {
        // 优先命中被动缓存：0 毫秒、0 额外请求
        if (!forceRefresh) {
            const cached = TweetCache.get(status_id);
            if (cached) {
                const unwrapped = TweetUnwrapper.unwrap(cached);
                if (unwrapped && unwrapped.legacy) return unwrapped;
            }
        }

        const cookies = Utils.getCookie();
        const queryId = await QueryIdResolver.resolve(storage, forceRefresh);
        const bearer = QueryIdResolver.resolveBearer(storage);
        const featuresQs = QueryIdResolver.resolveFeatures(storage);

        if (storage) {
            if (bearer) await storage.setSetting(Config.BEARER_STORAGE_KEY, bearer);
            if (QueryIdResolver.interceptedFeatures) {
                await storage.setSetting(Config.FEATURES_STORAGE_KEY, QueryIdResolver.interceptedFeatures);
            }
        }

        const params = new URLSearchParams({
            variables: JSON.stringify({
                tweetId: status_id,
                with_rux_injections: false,
                includePromotedContent: true,
                withCommunity: true,
                withQuickPromoteEligibilityTweetFields: true,
                withBirdwatchNotes: true,
                withVoice: true,
                withV2Timeline: true
            }),
            features: featuresQs
        });
        const url = `https://${location.hostname}/i/api/graphql/${queryId}/TweetResultByRestId?${params.toString()}`;

        const headers = {
            authorization: bearer,
            'x-twitter-active-user': 'yes',
            'x-twitter-client-language': cookies.lang || 'en'
        };
        if (cookies.ct0) headers['x-csrf-token'] = cookies.ct0;
        if (cookies.gt) headers['x-guest-token'] = cookies.gt;

        const retryIfQueryIdChanged = async () => {
            const refreshed = await QueryIdResolver.resolve(storage, true);
            if (refreshed && refreshed !== queryId) {
                return TwitterAPI.fetchTweetJson(status_id, storage, true);
            }
            return null;
        };

        const res = await fetch(url, { headers, credentials: 'include' });
        if (!res.ok) {
            if (!forceRefresh && (res.status === 400 || res.status === 404)) {
                const retried = await retryIfQueryIdChanged();
                if (retried) return retried;
            }
            const err = new Error('API_ERROR');
            err.code = 'API_ERROR';
            err.status = res.status;
            throw err;
        }

        const tweetDetail = await res.json();
        const raw = tweetDetail.data?.tweetResult?.result;
        if (raw) TweetCache.harvest(raw);
        const tweet = TweetUnwrapper.unwrap(raw);
        if (!tweet || !tweet.legacy) {
            if (!forceRefresh) {
                const retried = await retryIfQueryIdChanged();
                if (retried) return retried;
            }
            const err = new Error('API_EXPIRED');
            err.code = 'API_EXPIRED';
            throw err;
        }

        // storage.setSetting 内置脏检查，仅在值变化时才落盘
        if (storage && queryId) {
            await storage.setSetting(Config.QUERY_ID_STORAGE_KEY, queryId);
        }
        return tweet;
    }

    // 纯图片 DOM 直取兜底：当 GraphQL 全部失败时，直接从页面 <img> 提取原图 URL
    static fallbackExtractPhotosFromDOM(container, statusId, index = null) {
        if (!container) return [];
        const imgs = Array.from(container.querySelectorAll('img[src*="pbs.twimg.com/media/"]'));
        const seen = new Set();
        const medias = [];
        for (const img of imgs) {
            const src = img.getAttribute('src') || '';
            if (!src) continue;
            const orig = src.includes('?')
                ? src.replace(/([?&])name=[^&]+/, '$1name=orig')
                : (src.includes(':') ? src.replace(Config.MEDIA_SIZE_RE, ':orig') : `${src}:orig`);
            if (seen.has(orig)) continue;
            seen.add(orig);
            medias.push({ type: 'photo', media_url_https: orig });
        }
        if (index) {
            const idx = parseInt(index, 10) - 1;
            return medias[idx] ? [medias[idx]] : [];
        }
        return medias;
    }
}

class AnimatedGif {
    // Return a local color table and one palette index per pixel.
    static indexFrame(rgba) {
        const histogram = new Map();
        const pixels = new Uint8Array(rgba.length / 4);
        const bins = new Uint16Array(pixels.length);
        for (let p = 0; p < pixels.length; p++) {
            const i = p * 4;
            const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
            const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
            bins[p] = key;
            let bin = histogram.get(key);
            if (!bin) {
                bin = { key, rgb: [0, 0, 0], count: 0 };
                histogram.set(key, bin);
            }
            bin.rgb[0] += r;
            bin.rgb[1] += g;
            bin.rgb[2] += b;
            bin.count++;
        }
        const colors = [...histogram.values()];
        for (const color of colors) color.rgb = color.rgb.map(sum => sum / color.count);
        const palette = new Uint8Array(256 * 3);
        const lookup = new Uint8Array(32768);
        let entries = 0;
        function partition(group, depth) {
            if (group.length === 1 || depth === 8) {
                const sums = [0, 0, 0];
                let count = 0;
                for (const color of group) {
                    lookup[color.key] = entries;
                    count += color.count;
                    for (let c = 0; c < 3; c++) sums[c] += color.rgb[c] * color.count;
                }
                palette.set(sums.map(sum => Math.round(sum / count)), entries++ * 3);
                return;
            }
            const low = [255, 255, 255], high = [0, 0, 0];
            for (const { rgb } of group) {
                for (let c = 0; c < 3; c++) {
                    low[c] = Math.min(low[c], rgb[c]);
                    high[c] = Math.max(high[c], rgb[c]);
                }
            }
            const ranges = high.map((value, c) => value - low[c]);
            const channel = ranges.indexOf(Math.max(...ranges));
            group.sort((a, b) => a.rgb[channel] - b.rgb[channel]);
            const mid = group.length >> 1;
            partition(group.slice(0, mid), depth + 1);
            partition(group.slice(mid), depth + 1);
        }
        partition(colors, 0);
        for (let p = 0; p < pixels.length; p++) pixels[p] = lookup[bins[p]];
        return { palette, pixels };
    }

    static compress(pixels) {
        const clear = 256, end = 257;
        const dictionary = new Map();
        let next = 258, width = 9;
        const packed = new Uint8Array(pixels.length * 2 + 8);
        let length = 0, buffer = 0, bits = 0;
        function emit(code) {
            buffer |= code << bits;
            bits += width;
            while (bits >= 8) {
                packed[length++] = buffer & 255;
                buffer >>>= 8;
                bits -= 8;
            }
        }
        emit(clear);
        let prefix = pixels[0];
        for (let i = 1; i < pixels.length; i++) {
            const symbol = pixels[i];
            const key = prefix * 256 + symbol;
            const match = dictionary.get(key);
            if (match !== undefined) {
                prefix = match;
                continue;
            }
            emit(prefix);
            if (next < 4096) {
                dictionary.set(key, next++);
                if (next > (1 << width) && width < 12) width++;
            } else {
                emit(clear);
                dictionary.clear();
                next = 258;
                width = 9;
            }
            prefix = symbol;
        }
        emit(prefix);
        if (next === (1 << width) && width < 12) width++;
        emit(end);
        if (bits) packed[length++] = buffer & 255;
        // GIF image data uses length-prefixed blocks of up to 255 bytes.
        const blocks = new Uint8Array(2 + length + Math.ceil(length / 255));
        blocks[0] = 8;
        let offset = 1;
        for (let start = 0; start < length; start += 255) {
            const chunk = packed.subarray(start, Math.min(start + 255, length));
            blocks[offset++] = chunk.length;
            blocks.set(chunk, offset);
            offset += chunk.length;
        }
        return blocks;
    }

    static waitForVideo(video, event, update) {
        return new Promise((resolve, reject) => {
            const finish = error => {
                clearTimeout(timer);
                video.removeEventListener(event, ready);
                video.removeEventListener('error', failed);
                if (error) reject(error);
                else resolve();
            };
            const ready = () => finish();
            const failed = () => finish(new Error('GIF video decoding failed'));
            const timer = setTimeout(() => finish(new Error('GIF video decoding timed out')), 30000);
            video.addEventListener(event, ready);
            video.addEventListener('error', failed);
            try { update(); } catch (error) { finish(error); }
        });
    }

    static async fromBlob(source) {
        if (/^GIF8[79]a$/.test(await source.slice(0, 6).text())) return source.slice(0, source.size, 'image/gif');
        const video = document.createElement('video');
        const url = URL.createObjectURL(source);
        try {
            video.preload = 'auto';
            video.muted = true;
            await this.waitForVideo(video, 'loadeddata', () => { video.src = url; });
            const { videoWidth: w, videoHeight: h, duration } = video;
            if (!w || !h || w > 65535 || h > 65535 || !Number.isFinite(duration) || duration <= 0)
                throw new Error('Invalid GIF source dimensions or duration');
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            const size = [w & 255, w >> 8, h & 255, h >> 8];
            const parts = ['GIF89a', Uint8Array.from([...size, 0x70, 0, 0, 0x21, 0xff, 11]),
                           'NETSCAPE2.0', Uint8Array.of(3, 1, 0, 0, 0)];
            const frames = Math.max(1, Math.round(duration * 15));
            for (let i = 0; i < frames; i++) {
                const time = i * duration / frames;
                if (i) await this.waitForVideo(video, 'seeked', () => { video.currentTime = time + duration / (2 * frames); });
                ctx.drawImage(video, 0, 0);
                const { palette, pixels } = this.indexFrame(ctx.getImageData(0, 0, w, h).data);
                const delay = Math.max(1, Math.round((i + 1) * duration * 100 / frames) - Math.round(time * 100));
                parts.push(Uint8Array.from([0x21, 0xf9, 4, 4, delay & 255, delay >> 8, 0, 0,
                                            0x2c, 0, 0, 0, 0, ...size, 0x87]), palette, this.compress(pixels));
            }
            parts.push(Uint8Array.of(0x3b));
            return new Blob(parts, { type: 'image/gif' });
        } finally {
            video.removeAttribute('src');
            video.load();
            URL.revokeObjectURL(url);
        }
    }
}

class Downloader {
    constructor(env, storage) {
        this.env = env;
        this.storage = storage || null;
        this.timeout_ms = (storage && storage.downloadTimeoutMs) || Config.DOWNLOAD_TIMEOUT_MS;
    }

    async download(task) {
        this.timeout_ms = (this.storage && this.storage.downloadTimeoutMs) || Config.DOWNLOAD_TIMEOUT_MS;
        const isVideo = !!task.isVideo || /\.(mp4|m3u8)(\?|$)/i.test(task.url || '');
        // Only save a converted file after its bytes match the requested format.
        if (task.animatedGif || task.photoFormat) return this.viaBlob(task);
        if (this.env.hasGMDownload) {
            const gmResult = await this.viaGM(task);
            if (gmResult.ok) return gmResult;
            // 移动端走 GM 后不再回退 blob/openUrl，防止 Via 等浏览器触发双下载
            if (this.env.isMobile) return gmResult;
        }
        if (this.env.isMobile && isVideo) {
            return this.openUrl(task);
        }
        try {
            return await this.viaBlob(task);
        } catch (err) {
            return this.openUrl(task);
        }
    }

    viaGM(task) {
        return new Promise(resolve => {
            const isMobile = this.env.isMobile;
            let settled = false;
            let abortFn = null;
            let timer = 0;
            const finish = (ok, err) => {
                if (settled) return;
                settled = true;
                if (timer) clearTimeout(timer);
                resolve(ok ? { ok: true } : { ok: false, error: err });
            };

            try {
                const gmDl = typeof GM_download === 'function' ? GM_download : (GM && GM.download);
                const handle = gmDl({
                    url: task.url,
                    name: task.name,
                    onload: () => finish(true),
                    onerror: r => finish(false, r || { error: 'ERROR' }),
                    ontimeout: r => {
                        if (isMobile) finish(true);
                        else finish(false, r || { error: 'timeout', code: 'TIMEOUT' });
                    }
                });
                if (handle && typeof handle.abort === 'function') abortFn = () => handle.abort();
                if (handle && typeof handle.then === 'function') {
                    handle.then(() => finish(true)).catch(e => finish(false, e));
                }
                if (isMobile) {
                    // 移动端不再下一帧盲目假成功，给予短期窗口捕获即时权限/网络错误
                    timer = setTimeout(() => finish(true), 800);
                    return;
                }
                timer = setTimeout(() => {
                    try { abortFn && abortFn(); } catch (e) { /* ignore */ }
                    finish(false, { error: 'timeout', code: 'TIMEOUT' });
                }, this.timeout_ms);
            } catch (e) {
                finish(false, e);
            }
        });
    }

    async viaBlob(task) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeout_ms);
        try {
            let blob;
            if (typeof GM_xmlhttpRequest === 'function') {
                blob = await new Promise((resolve, reject) => {
                    const req = GM_xmlhttpRequest({
                        method: 'GET',
                        url: task.url,
                        responseType: 'blob',
                        onload: r => {
                            if (r.status >= 200 && r.status < 300) resolve(r.response);
                            else reject(new Error('HTTP_' + r.status));
                        },
                        onerror: () => reject(new Error('XHR_ERROR')),
                        ontimeout: () => reject(new Error('TIMEOUT'))
                    });
                    controller.signal.addEventListener('abort', () => {
                        try { req && req.abort && req.abort(); } catch (e) { /* ignore */ }
                        reject(new Error('TIMEOUT'));
                    }, { once: true });
                });
            } else {
                const res = await fetch(task.url, { signal: controller.signal, credentials: 'omit' });
                if (!res.ok) throw new Error('HTTP_' + res.status);
                blob = await res.blob();
            }
            clearTimeout(timer);
            try {
                if (task.animatedGif) blob = await AnimatedGif.fromBlob(blob);
                else if (task.photoFormat) blob = await Utils.convertPhoto(blob, task.photoFormat);
            } catch (error) {
                return { ok: false, error, conversionFailed: true };
            }
            const objectUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = objectUrl;
            a.download = task.name || 'download';
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                a.remove();
                URL.revokeObjectURL(objectUrl);
            }, 1500);
            return { ok: true };
        } finally {
            clearTimeout(timer);
        }
    }

    openUrl(task) {
        try {
            window.open(task.url, '_blank');
            Utils.showToast(task.toastMsg || 'Opened media URL');
            return { ok: true, opened: true };
        } catch (err) {
            return { ok: false, error: err };
        }
    }
}

class DownloadQueue {
    constructor(env, downloader) {
        this.tasks = [];
        this.active = 0;
        this.max_thread = env.maxThread;
        this.isMobile = !!env.isMobile;
        this.downloader = downloader;
    }

    add(task) {
        this.tasks.push(task);
        this.pump();
    }

    pump() {
        while (this.active < this.max_thread && this.tasks.length > 0) {
            const task = this.tasks.shift();
            this.active++;
            this.run(task).finally(() => {
                this.active--;
                this.pump();
            });
        }
    }

    async run(task) {
        const urls = (task.urls && task.urls.length) ? task.urls : [task.url];
        let lastError = null;
        const maxAttempt = this.isMobile ? 0 : 2;
        for (const url of urls) {
            task.url = url;
            for (let attempt = 0; attempt <= maxAttempt; attempt++) {
                task.retry = attempt;
                try {
                    const result = await this.downloader.download(task);
                    if (result && result.ok) {
                        try { task.onload && task.onload(); } catch (e) { /* ignore */ }
                        return;
                    }
                    if (result?.conversionFailed) {
                        console.warn('[TXD] Conversion failed', result.error);
                        task.onerror?.({ code: 'CONVERSION', cause: result.error });
                        return;
                    }
                    lastError = result && result.error;
                } catch (e) {
                    lastError = e;
                }
            }
        }
        try { task.onerror && task.onerror(lastError); } catch (e) { /* ignore */ }
    }
}

class UIManager {
    constructor(app) {
        this.app = app;
        this.lang = this.getLang();
        this.historyBtn = null;
        this.bookmarkedIds = new Set();
        this._fabQuietUntil = 0;
        this._prevOverflow = '';
    }

    injectCSS() {
        const modeClass = this.app.env.isMobile ? 'tmd-mobile' : 'tmd-desktop';
        document.documentElement.classList.add(modeClass);
        this.applyChromeTheme();
        Utils.injectStyle(Config.getCss());
        if (!document.getElementById('tmd-svg-defs') && document.body) {
            document.body.insertAdjacentHTML('beforeend', Config.svgSymbols);
        }
    }

    resolvedTheme() {
        const pref = this.app.storage.theme;
        if (pref === 'light' || pref === 'dark') return pref;
        try {
            if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
        } catch (e) { /* ignore */ }
        try {
            const bg = getComputedStyle(document.documentElement).backgroundColor;
            const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
            if (m && (+m[1] + +m[2] + +m[3]) / 3 < 80) return 'dark';
        } catch (e) { /* ignore */ }
        return 'light';
    }

    applyChromeTheme() {
        const dark = this.resolvedTheme() === 'dark';
        document.documentElement.classList.toggle('tmd-theme-dark', dark);
        document.documentElement.classList.toggle('tmd-theme-light', !dark);
    }

    successTitle() {
        return this.app.env.isMobile
            ? (this.lang.started || this.lang.completed)
            : this.lang.completed;
    }

    setButtonStatus(btn, css, title) {
        if (css) {
            btn.classList.remove('download', 'completed', 'exist', 'loading', 'failed');
            if (css === 'completed') {
                // 使用双 rAF 重新触发动画，避免 void btn.offsetWidth 强制同步回流
                requestAnimationFrame(() => btn.classList.add(css));
            } else {
                btn.classList.add(css);
            }
        }
        if (title) btn.title = title;
    }

    // 同步页面上所有匹配同一推文（或单张索引）的下载按钮状态
    syncButtonsByStatus(statusId, index = null, css = 'completed', title = null) {
        const selector = index
            ? `.tmd-down[data-tmd-btn-id="${statusId}"][data-tmd-idx="${index}"]`
            : `.tmd-down[data-tmd-btn-id="${statusId}"]`;
        document.querySelectorAll(selector).forEach(el => {
            if (el.classList.contains('loading')) return;
            this.setButtonStatus(el, css, title || this.successTitle());
        });
    }

    refreshAllButtonsFromStorage() {
        document.querySelectorAll('.tmd-down[data-tmd-btn-id]').forEach(el => {
            if (el.classList.contains('loading')) return;
            const statusId = el.dataset.tmdBtnId;
            const idx = el.dataset.tmdIdx || null;
            const { css, title } = this.downloadBtnState(statusId, idx);
            this.setButtonStatus(el, css, title);
        });
    }

    errorText(code) {
        const map = this.lang.errors || {};
        return map[code] || code || (map.ERROR || 'ERROR');
    }

    getLang() {
        const pref = this.app.storage.lang;
        if (pref !== 'auto' && Config.language[pref]) return Config.language[pref];
        const code = Utils.resolveLangCode(document.documentElement.lang);
        return Config.language[code] || Config.language.en;
    }

    tryClickBookmark(article, status_id) {
        if (!this.app.storage.autoBookmarkFlag || !article) return;
        if (status_id && this.bookmarkedIds.has(status_id)) return;
        const bookmarkBtn = article.querySelector('button[data-testid="bookmark"]');
        if (bookmarkBtn) {
            bookmarkBtn.click();
            if (status_id) this.bookmarkedIds.add(status_id);
        }
    }

    themeIcon(pref) {
        if (pref === 'auto') return Config.icon_svg.auto;
        return pref === 'dark' ? Config.icon_svg.moon : Config.icon_svg.sun;
    }

    downloadBtnState(statusId, index = null) {
        const exist = this.app.storage.isDownloaded(statusId, index);
        return {
            css: exist ? 'exist' : 'download',
            title: exist ? this.lang.completed : this.lang.download
        };
    }

    createMediaDownloadBtn(extraClass, statusCss, title) {
        const btnDown = document.createElement('div');
        btnDown.innerHTML = `<div><div><svg viewBox="0 0 24 24" style="width: 18px; height: 18px;">${Config.svgUse}</svg></div></div>`;
        btnDown.classList.add('tmd-down', extraClass);
        this.setButtonStatus(btnDown, statusCss, title);
        return btnDown;
    }

    wireDownloadBtn(btn, { statusId, index = null, article = null, retweeterName = 'unknown', retweeterId = 'unknown' }) {
        btn.dataset.tmdBtnId = statusId;
        if (index != null) btn.dataset.tmdIdx = String(index);
        btn.onclick = e => {
            e.preventDefault();
            e.stopPropagation();
            this.app.handleDownloadClick(btn, statusId, index, retweeterName, retweeterId, article);
        };
    }

    attachImgOverlay(parent, statusId, index, article, retweeterName, retweeterId) {
        parent.style.position = 'relative';
        const { css, title } = this.downloadBtnState(statusId, index);
        const btn = this.createMediaDownloadBtn('tmd-img', css, title);
        parent.appendChild(btn);
        this.wireDownloadBtn(btn, { statusId, index, article, retweeterName, retweeterId });
    }

    async confirmClearHistory() {
        const msg = (this.lang.dialog && this.lang.dialog.clear_confirm) || 'Clear all?';
        if (!confirm(msg)) return false;
        await this.app.storage.clearHistory();
        this.refreshAllButtonsFromStorage();
        return true;
    }

    bindHistoryItemActions(goBtn, delBtn, item, rowEl, onDeleted) {
        const baseId = StorageManager.baseStatusId(item.id);
        if (goBtn) {
            goBtn.onclick = () => window.open(`https://x.com/i/status/${baseId}`, '_blank');
        }
        delBtn.onclick = async () => {
            const msg = (this.lang.dialog && this.lang.dialog.del_confirm) || 'Delete this record?';
            if (!confirm(msg)) return;
            await this.app.storage.removeHistory(item.id);
            if (rowEl && rowEl.parentNode) rowEl.remove();
            this.refreshAllButtonsFromStorage();
            onDeleted && onDeleted();
        };
    }

    setFabVisible(show) {
        if (this.historyBtn) this.historyBtn.classList.toggle('tmd-fab-hidden', !show);
    }

    closeModal(wrapper) {
        this._fabQuietUntil = Date.now() + 400;
        this.setFabVisible(true);
        if (wrapper && wrapper._tmdEscHandler) {
            document.removeEventListener('keydown', wrapper._tmdEscHandler);
        }
        document.documentElement.style.overflow = this._prevOverflow;
        if (wrapper && wrapper.parentNode) wrapper.remove();
    }

    fabIsQuiet() {
        return Date.now() < this._fabQuietUntil;
    }

    clampFabPos(x, y) {
        const size = 48;
        const maxX = Math.max(0, window.innerWidth - size);
        const maxY = Math.max(0, window.innerHeight - size);
        return {
            x: Math.min(maxX, Math.max(0, x)),
            y: Math.min(maxY, Math.max(0, y))
        };
    }

    applyFabPosition() {
        const btn = this.historyBtn;
        if (!btn || !this.app.env.isMobile) return;
        const pos = this.app.storage.fabPos;
        if (!pos) return;
        const { x, y } = this.clampFabPos(pos.x, pos.y);
        btn.style.left = x + 'px';
        btn.style.top = y + 'px';
        btn.style.right = 'auto';
        btn.style.bottom = 'auto';
    }

    bindFabDrag(btn) {
        if (!this.app.env.isMobile) {
            btn.onclick = () => { if (!this.fabIsQuiet()) this.showModal(); };
            return;
        }
        let startX = 0, startY = 0, origX = 0, origY = 0, dragged = false;
        const threshold = 8;
        btn.addEventListener('pointerdown', e => {
            if (e.button != null && e.button !== 0) return;
            const rect = btn.getBoundingClientRect();
            startX = e.clientX; startY = e.clientY;
            origX = rect.left; origY = rect.top;
            dragged = false;
            try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            const move = ev => {
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                if (!dragged && (dx * dx + dy * dy) < threshold * threshold) return;
                dragged = true;
                const { x, y } = this.clampFabPos(origX + dx, origY + dy);
                btn.style.left = x + 'px';
                btn.style.top = y + 'px';
                btn.style.right = 'auto';
                btn.style.bottom = 'auto';
            };
            const up = () => {
                btn.removeEventListener('pointermove', move);
                btn.removeEventListener('pointerup', up);
                btn.removeEventListener('pointercancel', up);
                if (dragged) {
                    this.app.storage.setSetting('tmd_fab_pos', {
                        x: parseFloat(btn.style.left),
                        y: parseFloat(btn.style.top)
                    });
                } else if (!this.fabIsQuiet()) {
                    this.showModal();
                }
            };
            btn.addEventListener('pointermove', move);
            btn.addEventListener('pointerup', up);
            btn.addEventListener('pointercancel', up);
        });
    }

    bindSheetClose(dialog, close) {
        if (!this.app.env.isMobile) return;
        const targets = [dialog.querySelector('.tmd-sheet-handle'), dialog.querySelector('.tmd-modal-header')];
        targets.forEach(el => {
            if (!el) return;
            el.addEventListener('pointerdown', e => {
                const y0 = e.clientY;
                try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
                const move = ev => {
                    if (ev.clientY - y0 > 80) {
                        cleanup();
                        close();
                    }
                };
                const cleanup = () => {
                    el.removeEventListener('pointermove', move);
                    el.removeEventListener('pointerup', cleanup);
                    el.removeEventListener('pointercancel', cleanup);
                };
                el.addEventListener('pointermove', move);
                el.addEventListener('pointerup', cleanup);
                el.addEventListener('pointercancel', cleanup);
            });
        });
    }

    fillSelect(select, items, current) {
        items.forEach(({ val, txt }) => {
            const opt = Utils.$el(select, 'option', '', txt);
            opt.value = String(val);
            if (current === val || String(current) === String(val)) opt.selected = true;
        });
    }

    createLangSelect(wrapper, getView, extraClass = '') {
        const select = document.createElement('select');
        select.className = `tmd-lang-select ${extraClass}`.trim();
        this.fillSelect(select, [
            { val: 'auto', txt: 'Auto' },
            { val: 'en', txt: 'English' },
            { val: 'zh', txt: '简体中文' }
        ], this.app.storage.lang);
        select.onchange = async () => {
            await this.app.storage.setSetting('tmd_lang', select.value);
            this.closeModal(wrapper);
            this.showModal(getView());
        };
        return select;
    }

    renderHistoryUI() {
        this.historyBtn = document.createElement('button');
        this.historyBtn.type = 'button';
        this.historyBtn.title = this.lang.history;
        this.historyBtn.classList.add('tmd-history-btn');
        Utils.$el(this.historyBtn, 'span', 'tmd-fab-icon');
        document.body.appendChild(this.historyBtn);
        this.applyFabPosition();
        this.bindFabDrag(this.historyBtn);
    }

    formatDt(ts) {
        if (!ts) return this.lang.unknown_date || 'Unknown Date';
        return Utils.formatDate(ts, 'YYYY/MM/DD hh:mm', true);
    }

    showModal(startView = 'history') {
        this.lang = this.getLang();
        let currentView = startView;
        const dialogLang = this.lang.dialog || {};

        this.historyBtn?.blur();
        this.setFabVisible(false);
        this._prevOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        const shell = this.createModalShell(dialogLang, () => currentView);
        const { wrapper, titleEl, backBtn, settingsBtn, clearBtn, historyContainer, settingsContainer } = shell;

        this.bindFilenamePatternUI(settingsContainer, dialogLang, wrapper);

        const updateView = () => {
            if (currentView === 'history') {
                this.renderHistoryView(historyContainer, titleEl, backBtn, settingsBtn, clearBtn, settingsContainer, updateView);
            } else {
                titleEl.textContent = dialogLang.title || 'Settings';
                backBtn.style.display = 'flex';
                settingsBtn.style.display = 'none';
                clearBtn.style.display = 'none';
                historyContainer.style.display = 'none';
                settingsContainer.style.display = 'block';
            }
        };

        clearBtn.onclick = async () => {
            if (await this.confirmClearHistory()) updateView();
        };

        settingsBtn.onclick = () => { currentView = 'settings'; updateView(); };
        backBtn.onclick = () => { currentView = 'history'; updateView(); };
        updateView();
    }

    createModalShell(dialogLang, getView) {
        const isMobile = this.app.env.isMobile;
        const wrapper = Utils.$el(document.body, 'div', 'tmd-modal-wrapper');
        const close = () => this.closeModal(wrapper);
        const openedAt = Date.now();
        wrapper.addEventListener('click', (e) => {
            if (Date.now() - openedAt < 400) {
                e.preventDefault();
                e.stopPropagation();
                return;
            }
            if (e.target === wrapper) close();
        }, true);

        const escHandler = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                close();
            }
        };
        wrapper._tmdEscHandler = escHandler;
        document.addEventListener('keydown', escHandler);

        const dialog = Utils.$el(wrapper, 'div', 'tmd-modal-dialog');
        Utils.$el(dialog, 'div', 'tmd-sheet-handle');

        const header = Utils.$el(dialog, 'div', 'tmd-modal-header');
        const headerLeft = Utils.$el(header, 'div', 'tmd-modal-header-left');
        const backBtn = Utils.$el(headerLeft, 'button', 'tmd-icon-btn', null, Config.icon_svg.back);
        backBtn.type = 'button';
        const titleEl = Utils.$el(headerLeft, 'h3', 'tmd-modal-title', '');
        const headerActions = Utils.$el(header, 'div', 'tmd-modal-actions');

        if (!isMobile) {
            headerActions.appendChild(this.createLangSelect(wrapper, getView));

            const themeBtn = Utils.$el(headerActions, 'button', 'tmd-icon-btn', null, this.themeIcon(this.app.storage.theme));
            themeBtn.type = 'button';
            themeBtn.title = this.lang.toggle_theme || 'Theme';
            themeBtn.onclick = async () => {
                const order = { auto: 'light', light: 'dark', dark: 'auto' };
                const newTheme = order[this.app.storage.theme] || 'auto';
                await this.app.storage.setSetting('tmd_theme', newTheme);
                this.applyChromeTheme();
                themeBtn.innerHTML = this.themeIcon(newTheme);
            };
        }

        const settingsBtn = Utils.$el(headerActions, 'button', 'tmd-icon-btn', null, Config.icon_svg.settings);
        settingsBtn.type = 'button';
        settingsBtn.title = this.lang.settings || 'Settings';

        const clearBtn = Utils.$el(headerActions, 'button', 'tmd-icon-btn danger', null, Config.icon_svg.clear);
        clearBtn.type = 'button';
        clearBtn.title = dialogLang.clear_history || 'Clear History';

        const closeBtn = Utils.$el(headerActions, 'button', 'tmd-icon-btn', null, Config.icon_svg.close);
        closeBtn.type = 'button';
        closeBtn.onclick = close;

        const historyContainer = Utils.$el(dialog, 'div', 'tmd-modal-content');
        const settingsContainer = Utils.$el(dialog, 'div', 'tmd-modal-settings');

        this.bindSheetClose(dialog, close);
        return { wrapper, titleEl, backBtn, settingsBtn, clearBtn, historyContainer, settingsContainer };
    }

    mountPagedList(historyContainer, items, listParent, renderItem) {
        const moreBtn = Utils.$el(historyContainer, 'button', 'tmd-load-more', this.lang.load_more || 'Load more');
        moreBtn.type = 'button';
        let shown = 0;
        const append = () => {
            const next = Math.min(shown + Config.PAGE_SIZE, items.length);
            const frag = document.createDocumentFragment();
            for (let i = shown; i < next; i++) renderItem(frag, items[i]);
            listParent.appendChild(frag);
            shown = next;
            moreBtn.style.display = shown < items.length ? 'block' : 'none';
        };
        moreBtn.onclick = append;
        append();
    }

    createLazyThumb(parent, rawThumb) {
        const url = Utils.expandThumb(rawThumb);
        if (!url) return null;
        const img = Utils.$el(parent, 'img', 'tmd-thumb');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = url;
        return img;
    }

    renderHistoryView(historyContainer, titleEl, backBtn, settingsBtn, clearBtn, settingsContainer, updateView) {
        const updateTitle = () => {
            titleEl.textContent = `${this.lang.history || 'History'} (${this.app.storage.history.length})`;
        };
        updateTitle();
        backBtn.style.display = 'none';
        settingsBtn.style.display = 'flex';
        clearBtn.style.display = 'flex';
        historyContainer.style.display = 'block';
        settingsContainer.style.display = 'none';
        historyContainer.textContent = '';

        if (this.app.storage.history.length === 0) {
            Utils.$el(historyContainer, 'p', 'tmd-empty-text', this.lang.empty || 'Empty');
            return;
        }

        const onDeleted = () => {
            updateTitle();
            if (this.app.storage.history.length === 0) updateView();
        };

        const tableLang = this.lang.table || {};
        const items = [...this.app.storage.history].reverse();

        if (this.app.env.isMobile) {
            const list = Utils.$el(historyContainer, 'div', 'tmd-card-list');
            this.mountPagedList(historyContainer, items, list, (frag, item) => {
                const card = Utils.$el(frag, 'div', 'tmd-card');
                this.createLazyThumb(card, item.thumb);
                const body = Utils.$el(card, 'div', 'tmd-card-body');
                Utils.$el(body, 'div', 'tmd-card-user', item.user || '-');
                Utils.$el(body, 'div', 'tmd-card-meta', `${item.type || '-'} · ${this.formatDt(item.time)}`);

                const actions = Utils.$el(card, 'div', 'tmd-card-actions');
                const delBtn = Utils.$el(actions, 'button', 'tmd-action-btn del', tableLang.del || 'Delete');
                delBtn.type = 'button';
                this.bindHistoryItemActions(null, delBtn, item, card, onDeleted);
                card.addEventListener('click', e => {
                    if (e.target.closest('button')) return;
                    window.open(`https://x.com/i/status/${StorageManager.baseStatusId(item.id)}`, '_blank');
                });
            });
        } else {
            const tableWrap = Utils.$el(historyContainer, 'div', 'tmd-table-wrapper');
            const table = Utils.$el(tableWrap, 'table', 'tmd-table');
            const trHead = Utils.$el(Utils.$el(table, 'thead'), 'tr');
            ['thumb', 'user', 'type', 'postTime', 'downTime', 'action'].forEach(k => {
                Utils.$el(trHead, 'th', '', tableLang[k] || k);
            });
            const tbody = Utils.$el(table, 'tbody');
            this.mountPagedList(historyContainer, items, tbody, (frag, item) => {
                const tr = Utils.$el(frag, 'tr');
                const tdThumb = Utils.$el(tr, 'td');
                if (!this.createLazyThumb(tdThumb, item.thumb)) tdThumb.textContent = '-';
                Utils.$el(tr, 'td', '', item.user || '-');
                Utils.$el(tr, 'td', '', item.type || '-');
                Utils.$el(tr, 'td', '', this.formatDt(item.postTime));
                Utils.$el(tr, 'td', '', this.formatDt(item.time));
                const tdAction = Utils.$el(tr, 'td');
                const goBtn = Utils.$el(tdAction, 'button', 'tmd-action-btn', tableLang.go || 'Go');
                const delBtn = Utils.$el(tdAction, 'button', 'tmd-action-btn del', tableLang.del || 'Delete');
                this.bindHistoryItemActions(goBtn, delBtn, item, tr, onDeleted);
            });
        }
    }

    bindFilenamePatternUI(settingsContainer, dialogLang, wrapper) {
        settingsContainer.textContent = '';
        const isMobile = this.app.env.isMobile;

        if (isMobile) {
            const langRow = Utils.$el(settingsContainer, 'div', 'tmd-option-row');
            Utils.$el(langRow, 'label', 'tmd-pattern-label', this.lang.language || 'Language');
            langRow.appendChild(this.createLangSelect(wrapper, () => 'settings', 'tmd-option-select'));

            const themeRow = Utils.$el(settingsContainer, 'div', 'tmd-option-row');
            Utils.$el(themeRow, 'label', 'tmd-pattern-label', this.lang.toggle_theme || 'Theme');
            const themeSelect = Utils.$el(themeRow, 'select', 'tmd-option-select');
            this.fillSelect(themeSelect, [
                { val: 'auto', txt: this.lang.theme_auto || 'Auto' },
                { val: 'light', txt: this.lang.theme_light || 'Light' },
                { val: 'dark', txt: this.lang.theme_dark || 'Dark' }
            ], this.app.storage.theme);
            themeSelect.onchange = async () => {
                await this.app.storage.setSetting('tmd_theme', themeSelect.value);
                this.applyChromeTheme();
            };
        }

        const topRow = Utils.$el(settingsContainer, 'div', 'tmd-pattern-header tmd-settings-top');
        const checkCol = Utils.$el(topRow, 'div', 'tmd-checkbox-col');

        const addCheckbox = (text, checked, onChange) => {
            const label = Utils.$el(checkCol, 'label', 'tmd-checkbox-label');
            const input = Utils.$el(label, 'input');
            input.type = 'checkbox';
            input.checked = checked;
            Utils.$el(label, 'span', '', text);
            input.onchange = () => onChange(input.checked);
        };

        addCheckbox(dialogLang.save_history || 'Remember download history', this.app.storage.saveHistoryFlag,
            v => this.app.storage.setSetting('save_history', v));
        addCheckbox(dialogLang.auto_bookmark || 'Auto Bookmark', this.app.storage.autoBookmarkFlag,
            v => this.app.storage.setSetting('auto_bookmark', v));

        if (!isMobile) {
            const shortcutLabel = Utils.$el(topRow, 'div', 'tmd-pattern-label tmd-shortcut-row');
            shortcutLabel.textContent = dialogLang.shortcut || 'Shortcut:';
            const shortcutInput = Utils.$el(shortcutLabel, 'input', 'tmd-textarea tmd-shortcut-input');
            shortcutInput.maxLength = 1;
            shortcutInput.value = this.app.storage.shortcutKey || 'D';
            shortcutInput.oninput = () => { shortcutInput.value = shortcutInput.value.toUpperCase(); };
            shortcutInput.onchange = () => this.app.storage.setSetting('shortcut_key', shortcutInput.value || 'D');
        }

        const extra = Utils.$el(settingsContainer, 'div', 'tmd-extra-options');
        const storage = this.app.storage;
        const addFormat = (key, options, label) => {
            const row = Utils.$el(extra, 'label', 'tmd-option-row');
            Utils.$el(row, 'span', 'tmd-pattern-label', dialogLang[key]);
            const select = Utils.$el(row, 'select', 'tmd-option-select');
            select.name = key;
            this.fillSelect(select, options.map(val => ({ val, txt: label(val) })), storage[StorageManager.SETTING_FIELDS[key]]);
            select.onchange = () => {
                storage.setSetting(key, select.value);
                updatePreview();
            };
        };
        addFormat('photo_format', StorageManager.PHOTO_FORMATS, v => v === 'original' ? dialogLang.original : v.toUpperCase());
        addFormat('gif_format', StorageManager.GIF_FORMATS, v => v.toUpperCase());
        addFormat('index_width', StorageManager.INDEX_WIDTHS, v => v ? String(1).padStart(v, '0') : dialogLang.no_padding);


        const historyRow = Utils.$el(extra, 'div', 'tmd-option-row');
        Utils.$el(historyRow, 'label', 'tmd-pattern-label', dialogLang.history_limit || 'History limit:');
        const historySelect = Utils.$el(historyRow, 'select', 'tmd-option-select');
        this.fillSelect(historySelect,
            StorageManager.HISTORY_LIMIT_OPTIONS.map(val => ({
                val, txt: val === 0 ? (dialogLang.history_unlimited || 'Unlimited') : String(val)
            })), this.app.storage.historyLimit);
        historySelect.onchange = () => this.app.storage.setSetting('history_limit', Number(historySelect.value));

        if (!isMobile) {
            const timeoutRow = Utils.$el(extra, 'div', 'tmd-option-row');
            Utils.$el(timeoutRow, 'label', 'tmd-pattern-label', dialogLang.download_timeout || 'Download timeout:');
            const timeoutSelect = Utils.$el(timeoutRow, 'select', 'tmd-option-select');
            const labels = {
                30000: dialogLang.timeout_30s || '30 sec',
                45000: dialogLang.timeout_45s || '45 sec',
                90000: dialogLang.timeout_90s || '90 sec'
            };
            this.fillSelect(timeoutSelect,
                StorageManager.TIMEOUT_OPTIONS.map(val => ({ val, txt: labels[val] || String(val) })),
                this.app.storage.downloadTimeoutMs);
            timeoutSelect.onchange = () => this.app.storage.setSetting('download_timeout', Number(timeoutSelect.value));
        }

        const clearHistoryBtn = Utils.$el(extra, 'button', 'tmd-btn-clear-history', dialogLang.clear_history || 'Clear History');
        clearHistoryBtn.onclick = () => this.confirmClearHistory();

        const patternHeader = Utils.$el(settingsContainer, 'div', 'tmd-pattern-header tmd-pattern-block');
        Utils.$el(patternHeader, 'label', 'tmd-pattern-label', dialogLang.pattern || 'File Pattern');
        const resetBtn = Utils.$el(patternHeader, 'button', 'tmd-btn-reset', dialogLang.reset || '(Reset)');

        const patternInput = Utils.$el(settingsContainer, 'textarea', 'tmd-textarea');
        let tagContainer;
        if (isMobile) {
            const details = Utils.$el(settingsContainer, 'details', 'tmd-tag-details');
            Utils.$el(details, 'summary', '', dialogLang.pattern_tags || 'Filename tags');
            tagContainer = Utils.$el(details, 'div', 'tmd-tag-container');
        } else {
            tagContainer = Utils.$el(settingsContainer, 'div', 'tmd-tag-container');
        }

        const tagsDict = dialogLang.tags || {};
        const persistPattern = () => {
            const val = patternInput.value.trim();
            if (!val) return;
            this.app.storage.setSetting('filename', val);
        };
        const debouncedPersist = Utils.debounce(persistPattern, 300);

        Object.keys(tagsDict).forEach(tagText => {
            const tagBtn = Utils.$el(tagContainer, 'div', 'tmd-available-tag', tagsDict[tagText]);
            tagBtn.onclick = () => {
                const start = patternInput.selectionStart || 0;
                const end = patternInput.selectionEnd || 0;
                const val = patternInput.value || '';
                patternInput.value = val.substring(0, start) + tagText + val.substring(end);
                patternInput.selectionStart = patternInput.selectionEnd = start + tagText.length;
                patternInput.focus();
                updatePreview();
                debouncedPersist();
            };
        });

        Utils.$el(settingsContainer, 'div', 'tmd-pattern-hint', dialogLang.pattern_hint || '');
        Utils.$el(settingsContainer, 'div', 'tmd-pattern-label tmd-preview-label', dialogLang.preview || 'Preview:');
        const previewBox = Utils.$el(settingsContainer, 'div', 'tmd-preview-box');
        const previewError = Utils.$el(settingsContainer, 'div', 'tmd-preview-error', dialogLang.empty_pattern || 'Empty');
        const doneBtn = Utils.$el(settingsContainer, 'button', 'tmd-btn-save', dialogLang.close || 'Close');

        const updatePreview = () => {
            const val = patternInput.value.trim();
            if (!val) {
                previewError.style.display = 'block';
                previewBox.style.display = 'none';
                doneBtn.disabled = true;
                return;
            }
            previewError.style.display = 'none';
            previewBox.style.display = 'block';
            doneBtn.disabled = false;

            const mockInfo = {
                'status-id': '114514', 'user-name': '博麗神主', 'user-id': 'korindo',
                'rt-user-name': '芙兰朵露', 'rt-user-id': 'Flandre',
                'fav-count': '325', 'file-type': 'type', 'file-name': 'original_pic',
                'media-count': '7', 'index': storage.formatIndex(1)
            };

            const { out, datetime, textLength, usedTags } = Utils.resolvePatternMeta(val);
            mockInfo['date-time'] = Utils.formatDate(Date.now(), datetime);
            mockInfo['date-time-local'] = Utils.formatDate(Date.now(), datetime, true);
            mockInfo['full-text'] = 'Full Text'.substring(0, textLength);

            const literalExt = storage.photoFormat === 'original' ? 'jpg' : storage.photoFormat;
            const indexSuffix = usedTags.has('index') || usedTags.has('file-name') ? '' : '-' + mockInfo.index;
            previewBox.textContent = Utils.buildFilename(out, mockInfo, { literalExt, indexSuffix });
        };

        resetBtn.onclick = () => {
            patternInput.value = Config.defaultFilename;
            updatePreview();
            persistPattern();
        };

        patternInput.addEventListener('input', () => {
            updatePreview();
            debouncedPersist();
        });
        patternInput.addEventListener('blur', () => {
            debouncedPersist.cancel();
            persistPattern();
        });

        patternInput.value = this.app.storage.filenamePattern || Config.defaultFilename;
        updatePreview();

        doneBtn.onclick = () => {
            debouncedPersist.cancel();
            persistPattern();
            Utils.showToast(this.lang.saved || 'Saved');
            this.closeModal(wrapper);
        };
    }

    extractStatusId(href) {
        if (!href) return null;
        const part = href.split('/status/')[1];
        return part ? (part.split(/[/?#]/)[0] || null) : null;
    }

    extractMediaIndex(href) {
        const m = (href || '').match(Config.STATUS_MEDIA_INDEX_RE);
        return m ? m[1] : null;
    }

    findPrimaryStatusId(article) {
        // 优先取时间戳所在的推文链接，避免误抓引用推或正文里的 /status/ 链接
        const timeLink = article.querySelector('time')?.closest('a[href*="/status/"]');
        if (timeLink) return this.extractStatusId(timeLink.href);
        const anyLink = article.querySelector('a[href*="/status/"]');
        return anyLink ? this.extractStatusId(anyLink.href) : null;
    }

    addButtonsToArticle(article) {
        if (!article) return;

        const statusId = this.findPrimaryStatusId(article);
        const boundId = article.dataset.tmdStatus;
        if (boundId && statusId && boundId !== statusId) {
            article.querySelectorAll('.tmd-down').forEach(el => el.remove());
            delete article.dataset.tmdStatus;
        }
        if (!statusId) return;

        let retweeterName = '';
        let retweeterId = '';

        // 移除易误判投票/加载条的 div[role="progressbar"]，补上 a[href*="/video/"]
        const media = article.querySelector(
            'a[href*="/photo/1"],a[href*="/video/"],button[data-testid="playButton"],a[href="/settings/content_you_see"],div.media-image-container,div.media-preview-container,div[data-testid="videoPlayer"]'
        );
        if (media) {
            const socialContext = article.querySelector('[data-testid="socialContext"]');
            if (socialContext) {
                const rawText = socialContext.textContent.trim();
                const lastSpaceIndex = rawText.lastIndexOf(' ');
                retweeterName = lastSpaceIndex !== -1 ? rawText.substring(0, lastSpaceIndex).trim() : rawText;
                const href = socialContext.closest('a')?.getAttribute('href');
                retweeterId = href ? href.split(/[?#]/)[0].replace(/^\/+/, '') : '';
            }

            const hasToolbar = article.querySelector('.tmd-down:not(.tmd-img):not(.tmd-media)');
            const group = article.querySelector('div[role="group"]:last-of-type, ul.tweet-actions, ul.tweet-detail-actions');
            if (!hasToolbar && group) {
                const shareCandidates = Array.from(group.querySelectorAll(':scope>div>div, li.tweet-action-item>a, li.tweet-detail-action-item>a'));
                const lastShare = shareCandidates.pop();
                if (lastShare && lastShare.parentNode) {
                    const btnShare = lastShare.parentNode;
                    const btnDown = btnShare.cloneNode(true);
                    btnDown.querySelector('button')?.removeAttribute('disabled');
                    const svg = btnDown.querySelector('svg');
                    if (svg) svg.innerHTML = Config.svgUse;

                    const { css, title } = this.downloadBtnState(statusId);
                    btnDown.classList.add('tmd-down');
                    this.setButtonStatus(btnDown, css, title);

                    btnShare.parentNode.insertBefore(btnDown, btnShare.nextSibling);
                    this.wireDownloadBtn(btnDown, {
                        statusId, article, retweeterName, retweeterId
                    });
                    article.dataset.tmdStatus = statusId;
                }
            }
        }

        const imgs = article.querySelectorAll('a[href*="/photo/"], a[href*="/video/"]');
        if (imgs.length > 1) {
            imgs.forEach(img => {
                const parent = img.parentNode;
                if (!parent || parent.querySelector('.tmd-img')) return;
                const index = this.extractMediaIndex(img.href);
                if (!index) return;
                this.attachImgOverlay(parent, statusId, index, article, retweeterName, retweeterId);
                article.dataset.tmdStatus = statusId;
            });
        }
    }

    isDialogish(node) {
        if (!node || node.nodeType !== 1) return false;
        if (node.classList && (node.classList.contains('tmd-modal-wrapper') || node.classList.contains('tmd-toast'))) return false;
        if (node.getAttribute && node.getAttribute('role') === 'dialog') return true;
        if (node.closest && node.closest('[role="dialog"]')) return true;
        return !!(node.querySelector && node.querySelector('[role="dialog"]'));
    }

    addLightboxButtons(root) {
        if (!root || !root.querySelectorAll) return;
        const dialogs = new Set();
        if (root.getAttribute && root.getAttribute('role') === 'dialog') dialogs.add(root);
        if (root.closest) {
            const d = root.closest('[role="dialog"]');
            if (d) dialogs.add(d);
        }
        root.querySelectorAll('[role="dialog"]').forEach(d => dialogs.add(d));
        dialogs.forEach(dialog => {
            dialog.querySelectorAll('article').forEach(a => this.addButtonsToArticle(a));
            const items = dialog.querySelectorAll(Config.MEDIA_TILE);
            if (items.length) this.addButtonsToMediaList(Array.from(items));
            dialog.querySelectorAll('a[href*="/status/"][href*="/photo/"], a[href*="/status/"][href*="/video/"]').forEach(a => {
                if (!a.parentNode || a.parentNode.querySelector('.tmd-img')) return;
                const statusId = this.extractStatusId(a.href);
                const index = this.extractMediaIndex(a.href);
                if (!statusId || !index) return;
                this.attachImgOverlay(a.parentNode, statusId, index, dialog);
            });
        });
    }

    addButtonsToMediaList(listitems) {
        listitems.forEach(li => {
            const existing = li.querySelector(':scope > .tmd-media');
            const link = li.querySelector('a[href*="/status/"]');
            const statusId = !li.closest('article') && !li.querySelector('article') && link
                ? this.extractStatusId(link.href) : null;
            if (statusId && existing?.dataset.tmdBtnId === statusId && existing.onclick) return;
            existing?.remove();
            if (!statusId) return;

            const { css, title } = this.downloadBtnState(statusId);
            const btnDown = this.createMediaDownloadBtn('tmd-media', css, title);
            li.appendChild(btnDown);
            this.wireDownloadBtn(btnDown, { statusId });
        });
    }
}

class TwitterMediaDownloaderApp {
    constructor() {
        this.env = EnvDetect.detect();
        this.storage = new StorageManager();
        this.downloader = new Downloader(this.env, this.storage);
        this.queue = new DownloadQueue(this.env, this.downloader);
        this.ui = new UIManager(this);
        this.hoveredContainer = null;
        this._pendingNodes = new Set();
        this._flushScheduled = false;
    }

    async init() {
        // document-start 阶段第一时间挂载网络 Hook，不错过首屏请求
        QueryIdResolver.installNetworkHook();
        await this.storage.init();

        const bootUI = () => {
            this.ui.lang = this.ui.getLang();
            this.ui.injectCSS();
            this.ui.renderHistoryUI();
            this.bindDesktopHotkeys();
            this.startObserver();
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootUI, { once: true });
        } else {
            bootUI();
        }
    }

    bindDesktopHotkeys() {
        if (this.env.isMobile) return;
        document.addEventListener('mouseover', e => {
            const container = e.target.closest('article') || e.target.closest('[role="dialog"]') || e.target.closest('div[aria-labelledby]');
            if (container) this.hoveredContainer = container;
        }, { passive: true });

        document.addEventListener('keydown', e => {
            // 排除 Ctrl/Meta/Alt 组合键与输入法组合态，避免劫持 Ctrl+D / Alt+D
            if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
            const target = e.target;
            if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
            if (document.querySelector('.tmd-modal-wrapper')) return;
            if (!this.storage.shortcutKey || !e.key || e.key.toUpperCase() !== this.storage.shortcutKey.toUpperCase()) return;

            let container = this.hoveredContainer;
            if (!container || !document.body.contains(container)) {
                container = document.querySelector('[role="dialog"]') || document.querySelector('article');
            }
            if (!container) return;

            const btn = container.querySelector('.tmd-img:hover') || container.querySelector('.tmd-media:hover') || container.querySelector('.tmd-down');
            if (btn && !btn.classList.contains('loading')) {
                e.preventDefault();
                e.stopPropagation();
                if (typeof btn.onclick === 'function') btn.onclick(e);
                else btn.click();
            }
        });
    }

    findObserveRoot() {
        return document.querySelector('[data-testid="primaryColumn"]')
            || document.querySelector('main[role="main"]')
            || document.body;
    }

    startObserver() {
        const isOwnNode = (node) => node.classList && (
            node.classList.contains('tmd-down')
            || node.classList.contains('tmd-toast')
            || node.classList.contains('tmd-modal-wrapper')
            || node.classList.contains('tmd-history-btn')
        );

        const processNode = (node) => {
            if (!node || node.nodeType !== 1 || isOwnNode(node)) return;
            const articleSelf = node.tagName === 'ARTICLE' ? node : (node.closest && node.closest('article'));
            if (articleSelf) {
                this.ui.addButtonsToArticle(articleSelf);
            } else if (node.querySelectorAll) {
                node.querySelectorAll('article:not([data-tmd-status])').forEach(a => this.ui.addButtonsToArticle(a));
            }

            const tile = node.closest(Config.MEDIA_TILE);
            if (tile) this.ui.addButtonsToMediaList([tile]);
            this.ui.addButtonsToMediaList(node.querySelectorAll(Config.MEDIA_TILE));
            if (this.ui.isDialogish(node)) this.ui.addLightboxButtons(node);
        };

        const flush = () => {
            this._flushScheduled = false;
            const nodes = Array.from(this._pendingNodes);
            this._pendingNodes.clear();
            nodes.forEach(processNode);
        };

        const schedule = (node) => {
            if (!node || node.nodeType !== 1 || isOwnNode(node)) return;
            this._pendingNodes.add(node);
            if (!this._flushScheduled) {
                this._flushScheduled = true;
                requestAnimationFrame(flush);
            }
        };

        let rootObserver = null;
        const attach = (root) => {
            if (rootObserver) rootObserver.disconnect();
            rootObserver = new MutationObserver(ms => {
                for (let i = 0; i < ms.length; i++) {
                    const record = ms[i];
                    const tile = record.target.closest?.(Config.MEDIA_TILE);
                    if (tile) schedule(tile);
                    if (record.type === 'attributes' && record.attributeName === 'id'
                        && record.target.id.startsWith('urt:photos:')) schedule(record.target);
                    const added = ms[i].addedNodes;
                    for (let j = 0; j < added.length; j++) schedule(added[j]);
                }
            });
            rootObserver.observe(root, {
                childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'role', 'id']
            });
            this.ui.addButtonsToMediaList(root.querySelectorAll(Config.MEDIA_TILE));
            root.querySelectorAll && root.querySelectorAll('article:not([data-tmd-status])').forEach(a => this.ui.addButtonsToArticle(a));
        };

        let root = this.findObserveRoot();
        attach(root);

        // 仅在原观察根脱离文档时才重新查找 primaryColumn，避免每次 mutation 重复 querySelector
        if (root !== document.body) {
            new MutationObserver(ms => {
                if (!root || !root.isConnected) {
                    const next = this.findObserveRoot();
                    if (next && next !== root) {
                        root = next;
                        attach(root);
                    }
                }
                for (let i = 0; i < ms.length; i++) {
                    const added = ms[i].addedNodes;
                    for (let j = 0; j < added.length; j++) {
                        const node = added[j];
                        if (node.nodeType === 1 && this.ui.isDialogish(node)) schedule(node);
                    }
                }
            }).observe(document.body, { childList: true, subtree: true });
        }

        document.querySelectorAll('[role="dialog"]').forEach(d => this.ui.addLightboxButtons(d));
    }

    async handleDownloadClick(btn, statusId, index, retweeterName = 'unknown', retweeterId = 'unknown', article = null) {
        if (btn.classList.contains('loading')) return;
        // 已在历史中的按钮支持用户确认后重新下载，不再永久死锁
        if (btn.classList.contains('exist') || btn.classList.contains('completed')) {
            const msg = this.ui.lang.redownload_confirm || 'Download again?';
            if (!confirm(msg)) return;
        }
        this.ui.setButtonStatus(btn, 'loading');

        const fail = (code) => {
            const msg = this.ui.errorText(code);
            this.ui.setButtonStatus(btn, 'failed', msg);
            Utils.showToast(msg);
        };

        const { out, datetime, textLength, usedTags } = Utils.resolvePatternMeta(
            this.storage.filenamePattern || Config.defaultFilename
        );

        let tweet = null;
        let medias = [];
        let fromDomFallback = false;

        try {
            tweet = await TwitterAPI.fetchTweetJson(statusId, this.storage);
            medias = TweetUnwrapper.getMedias(tweet);
        } catch (e) {
            // GraphQL 失败时，尝试纯图片 DOM 直取兜底
            medias = TwitterAPI.fallbackExtractPhotosFromDOM(article, statusId, index);
            if (!medias.length) {
                fail((e && e.code) || 'API_ERROR');
                return;
            }
            fromDomFallback = true;
        }

        const totalMediaCount = medias.length;
        if (!fromDomFallback && index) {
            const idx = parseInt(index, 10) - 1;
            medias = medias[idx] ? [medias[idx]] : [];
        }

        if (medias.length === 0) {
            fail('MEDIA_NOT_FOUND');
            return;
        }

        const userResult = tweet?.core?.user_results?.result || {};
        const rawUser = userResult.legacy || userResult.core || userResult;
        const userScreenName = rawUser.screen_name || rawUser.username || 'unknown';
        const userDisplayName = rawUser.name || 'unknown';

        // 按需计算标签：只对模板里实际用到的字段执行正则清洗与日期格式化
        const info = {
            'status-id': statusId,
            'user-id': userScreenName,
            'user-name': usedTags.has('user-name') ? Utils.sanitizeFilenamePart(userDisplayName) : userDisplayName,
            'fav-count': tweet?.legacy?.favorite_count || 0,
            'media-count': totalMediaCount,
            'rt-user-id': retweeterId || 'unknown'
        };
        if (usedTags.has('rt-user-name')) {
            info['rt-user-name'] = Utils.sanitizeFilenamePart(retweeterName);
        }
        if (tweet?.legacy?.created_at) {
            if (usedTags.has('date-time')) info['date-time'] = Utils.formatDate(tweet.legacy.created_at, datetime);
            if (usedTags.has('date-time-local')) info['date-time-local'] = Utils.formatDate(tweet.legacy.created_at, datetime, true);
        }
        if (usedTags.has('full-text') && tweet) {
            const fullTextRaw = TweetUnwrapper.getFullText(tweet);
            info['full-text'] = Utils.sanitizeFilenamePart(
                fullTextRaw.replace(Config.TCO_RE, '').replace(/\n+/g, '\n')
            ).substring(0, textLength);
        }

        // 默认模板不含 {index} 且不含 {file-name} 时，自动追加 -1/-2 防止多图撞名
        const needAutoIndex = !usedTags.has('index') && !usedTags.has('file-name');

        let successCount = 0;
        let failCount = 0;
        let hlsCount = 0;
        let conversionFailed = false;
        const total = medias.length;
        const toastMsg = this.ui.lang.toast_open_url;
        const isMobile = this.env.isMobile;

        const checkDone = () => {
            if (successCount + failCount < total) return;
            const ok = isMobile ? successCount > 0 : failCount === 0;
            if (ok) {
                this.ui.syncButtonsByStatus(statusId, index, 'completed', this.ui.successTitle());
                // 自动书签改为下载判定成功后才触发，避免 404/HLS/失败也误加书签
                if (article) this.ui.tryClickBookmark(article, statusId);
                this.persistHistoryAfterDownload(statusId, index, userDisplayName, medias, tweet);
                return;
            }
            if (hlsCount === total) fail('HLS_NOT_SUPPORTED');
            else if (conversionFailed) fail('CONVERSION');
            else fail((!isMobile && successCount > 0) ? 'PARTIAL' : 'ERROR');
        };

        medias.forEach((media, i) => {
            const picked = TweetUnwrapper.pickMediaUrl(media);
            if (!picked?.primary || picked.maybeHls) {
                if (picked?.maybeHls) hlsCount++;
                failCount++;
                checkDone();
                return;
            }

            const mediaUrl = picked.primary;
            const fallbackExt = media.type === 'photo' ? 'jpg' : 'mp4';
            const { file, fileName, fileExt } = Utils.splitFileAndExt(mediaUrl, fallbackExt);
            const fileType = (media.type || 'photo').replace('animated_', '');
            const mediaIndex = this.storage.formatIndex(index || i + 1);
            const animatedGif = media.type === 'animated_gif' && this.storage.gifFormat === 'gif';
            const photoFormat = media.type === 'photo' && this.storage.photoFormat !== 'original'
                ? this.storage.photoFormat : null;

            const fileInfo = {
                ...info,
                file,
                'file-name': fileName,
                'file-ext': animatedGif ? 'gif' : (photoFormat || fileExt),
                'file-type': fileType,
                index: mediaIndex
            };

            const indexSuffix = (needAutoIndex && (total > 1 || index != null)) ? `-${mediaIndex}` : '';
            const outName = Utils.buildFilename(out, fileInfo, { indexSuffix });
            const tryUrls = [mediaUrl, ...(picked.fallbacks || [])];

            this.queue.add({
                url: tryUrls[0],
                animatedGif, photoFormat,
                urls: tryUrls,
                name: outName,
                isVideo: !!picked.isVideo || fileType === 'video' || fileType === 'gif',
                toastMsg,
                onload: () => { successCount++; checkDone(); },
                onerror: error => {
                    if (error?.code === 'CONVERSION') conversionFailed = true;
                    failCount++;
                    checkDone();
                }
            });
        });
    }

    persistHistoryAfterDownload(statusId, index, userName, medias, tweet) {
        if (!this.storage.saveHistoryFlag) return;
        const rawThumb = medias[0]?.media_url_https || '';
        const thumbUrl = rawThumb
            ? (rawThumb.includes('?')
                ? rawThumb.replace(/([?&])name=[^&]+/, '$1name=small')
                : rawThumb.replace(Config.MEDIA_SIZE_RE, '') + ':small')
            : '';
        this.storage.addHistory({
            id: StorageManager.historyKey(statusId, index),
            user: userName || '',
            type: medias.length > 1 ? 'Gallery' : (medias[0]?.type || 'photo').replace('animated_', ''),
            postTime: tweet?.legacy?.created_at ? new Date(tweet.legacy.created_at).getTime() : null,
            thumb: thumbUrl
        });
    }
}

new TwitterMediaDownloaderApp().init();
