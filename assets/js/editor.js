/**
 * Neatve Access Audit – block editor sidebar, status line and
 * pre-publish check.
 *
 * Plain JavaScript on top of the packages WordPress ships; no build step.
 *
 * @package NeatveAccessAudit
 */
( function ( wp, config ) {
	'use strict';

	var el = wp.element.createElement;
	var Fragment = wp.element.Fragment;
	var useState = wp.element.useState;
	var useEffect = wp.element.useEffect;
	var useCallback = wp.element.useCallback;
	var useRef = wp.element.useRef;

	var Button = wp.components.Button;
	var Spinner = wp.components.Spinner;
	var Notice = wp.components.Notice;
	var PanelBody = wp.components.PanelBody;
	var ToggleControl = wp.components.ToggleControl;

	var registerPlugin = wp.plugins.registerPlugin;
	var useSelect = wp.data.useSelect;
	var useDispatch = wp.data.useDispatch;
	var select = wp.data.select;
	var dispatch = wp.data.dispatch;
	var apiFetch = wp.apiFetch;
	var __ = wp.i18n.__;
	var _n = wp.i18n._n;
	var sprintf = wp.i18n.sprintf;
	var D = 'neatve-access-audit';

	// WordPress 6.6 moved these slots from wp.editPost to wp.editor.
	var slots = wp.editor && wp.editor.PluginSidebar ? wp.editor : wp.editPost || {};
	var PluginSidebar = slots.PluginSidebar;
	var PluginSidebarMoreMenuItem = slots.PluginSidebarMoreMenuItem;
	var PluginPrePublishPanel = slots.PluginPrePublishPanel;
	var PluginPostStatusInfo = slots.PluginPostStatusInfo;
	var PluginDocumentSettingPanel = slots.PluginDocumentSettingPanel || ( wp.editPost && wp.editPost.PluginDocumentSettingPanel );
	var TextControl = wp.components.TextControl;
	var TextareaControl = wp.components.TextareaControl;

	config = config || {};
	var SIDEBAR = 'nvaa-sidebar/nvaa-sidebar';
	var SEV = {
		error: __( 'Error', D ),
		warning: __( 'Warning', D ),
		notice: __( 'Notice', D ),
	};

	if ( ! PluginSidebar || ! registerPlugin ) {
		return;
	}

	function grade( s ) {
		return s === null || s === undefined ? 'none' : s >= 90 ? 'good' : s >= 60 ? 'fair' : 'poor';
	}

	/* ---------------- Shared check state (one request for all panels) ---------------- */

	var store = { result: null, busy: false, error: '', listeners: [] };
	function emit() {
		store.listeners.forEach( function ( fn ) {
			fn( Object.assign( {}, store ) );
		} );
	}
	function runCheck() {
		var editor = select( 'core/editor' );
		var content = editor.getEditedPostContent();
		store.busy = true;
		store.error = '';
		emit();
		return apiFetch( {
			path: '/nvaa/v1/scan/content',
			method: 'POST',
			data: { content: content, post_id: editor.getCurrentPostId() || 0 },
		} )
			.then( function ( r ) {
				store.result = r;
			} )
			.catch( function ( e ) {
				store.error = ( e && e.message ) || __( 'The check failed. Please try again.', D );
			} )
			.finally( function () {
				store.busy = false;
				emit();
			} );
	}
	function useCheck() {
		var state = useState( Object.assign( {}, store ) );
		useEffect( function () {
			var fn = state[ 1 ];
			store.listeners.push( fn );
			return function () {
				store.listeners = store.listeners.filter( function ( f ) {
					return f !== fn;
				} );
			};
		}, [] );
		return state[ 0 ];
	}

	/* ---------------- Find the block an issue belongs to ---------------- */

	function findBlock( issue ) {
		var be = select( 'core/block-editor' );
		var blocks = be.getClientIdsWithDescendants().map( function ( id ) {
			return be.getBlock( id );
		} );
		var ctx = issue.context || {};

		// Images: match by attachment id first.
		if ( ctx.attachment_id ) {
			for ( var i = 0; i < blocks.length; i++ ) {
				var a = blocks[ i ] && blocks[ i ].attributes;
				if ( a && ( a.id === ctx.attachment_id || a.mediaId === ctx.attachment_id ) ) {
					return blocks[ i ].clientId;
				}
			}
		}

		var snippet = issue.snippet || '';
		var text = snippet.replace( /<[^>]+>/g, ' ' ).replace( /\s+/g, ' ' ).trim().replace( /…$/, '' ).slice( 0, 40 );
		var url = ( snippet.match( /(?:src|href)="([^"]{8,})"/ ) || [] )[ 1 ];
		var tag = ( snippet.match( /^<([a-z0-9]+)/i ) || [] )[ 1 ];
		var tests = [];
		if ( url ) {
			tests.push( function ( html ) {
				return html.indexOf( url ) !== -1;
			} );
		}
		if ( text.length >= 4 ) {
			tests.push( function ( html ) {
				return html.replace( /<[^>]+>/g, ' ' ).replace( /\s+/g, ' ' ).indexOf( text ) !== -1;
			} );
		}
		if ( tag && /^h[1-6]$/i.test( tag ) && ! text ) {
			var re = new RegExp( '<' + tag + '[^>]*>\\s*</' + tag + '>', 'i' );
			tests.push( function ( html ) {
				return re.test( html );
			} );
		}

		// Prefer the innermost block, so leaf blocks first.
		var leaves = blocks.filter( function ( b ) {
			return b && ! ( b.innerBlocks && b.innerBlocks.length );
		} );
		var html = leaves.map( function ( b ) {
			try {
				return wp.blocks.getBlockContent( b );
			} catch ( e ) {
				return '';
			}
		} );
		for ( var t = 0; t < tests.length; t++ ) {
			for ( var j = 0; j < leaves.length; j++ ) {
				if ( html[ j ] && tests[ t ]( html[ j ] ) ) {
					return leaves[ j ].clientId;
				}
			}
		}
		return null;
	}

	/* ---------------- UI ---------------- */

	function Score( props ) {
		var s = props.score;
		var r = 26;
		var c = 2 * Math.PI * r;
		return el(
			'div',
			{ className: 'nvaa-ed-score is-' + grade( s ), role: 'img', 'aria-label': sprintf( __( 'Accessibility score: %d out of 100', D ), s ) },
			el(
				'svg',
				{ viewBox: '0 0 64 64', width: 64, height: 64, 'aria-hidden': 'true', focusable: 'false' },
				el( 'circle', { cx: 32, cy: 32, r: r, className: 'nvaa-ed-score__track' } ),
				el( 'circle', { cx: 32, cy: 32, r: r, className: 'nvaa-ed-score__value', strokeDasharray: c, strokeDashoffset: c - ( c * s ) / 100, transform: 'rotate(-90 32 32)' } )
			),
			el( 'span', { className: 'nvaa-ed-score__num', 'aria-hidden': 'true' }, s )
		);
	}

	function Issue( props ) {
		var i = props.issue;
		var selectBlock = useDispatch( 'core/block-editor' ).selectBlock;
		var missing = useState( false );
		var busy = useState( false );

		function locate() {
			var id = findBlock( i );
			if ( id ) {
				missing[ 1 ]( false );
				selectBlock( id );
				var node = document.querySelector( '[data-block="' + id + '"]' ) || ( document.querySelector( 'iframe[name="editor-canvas"]' ) && document.querySelector( 'iframe[name="editor-canvas"]' ).contentDocument.querySelector( '[data-block="' + id + '"]' ) );
				if ( node && node.scrollIntoView ) {
					node.scrollIntoView( { block: 'center', behavior: 'smooth' } );
				}
			} else {
				missing[ 1 ]( true );
			}
		}

		function ignore() {
			busy[ 1 ]( true );
			apiFetch( { path: '/nvaa/v1/posts/' + props.postId + '/ignore', method: 'POST', data: { fp: i.fp, ignore: ! i.ignored } } )
				.then( runCheck )
				.catch( function () {} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}

		var ctx = i.context || {};
		return el(
			'li',
			{ className: 'nvaa-ed-issue is-' + i.severity + ( i.ignored ? ' is-ignored' : '' ) },
			el( 'span', { className: 'nvaa-ed-sev is-' + i.severity }, SEV[ i.severity ] ),
			el( 'strong', { className: 'nvaa-ed-issue__title' }, i.title ),
			i.detail ? el( 'span', { className: 'nvaa-ed-issue__detail' }, i.detail ) : null,
			ctx.fg && ctx.bg
				? el(
						'span',
						{ className: 'nvaa-ed-swatch' },
						el( 'span', { style: { color: ctx.fg, background: ctx.bg } }, 'Aa' ),
						ctx.suggest ? el( Fragment, null, '→', el( 'span', { style: { color: ctx.suggest, background: ctx.bg } }, 'Aa' ), el( 'code', null, ctx.suggest ) ) : null
				  )
				: null,
			el( 'p', { className: 'nvaa-ed-issue__help' }, i.help ),
			el(
				'div',
				{ className: 'nvaa-ed-issue__actions' },
				el( Button, { variant: 'link', onClick: locate }, __( 'Select block', D ) ),
				props.postId && i.fp ? el( Button, { variant: 'link', onClick: ignore, isBusy: busy[ 0 ], disabled: busy[ 0 ] }, i.ignored ? __( 'Restore', D ) : __( 'Ignore', D ) ) : null
			),
			missing[ 0 ] ? el( 'p', { className: 'nvaa-ed-issue__missing' }, __( 'This comes from a dynamic block, shortcode or pattern, so it cannot be selected. Look for it in the preview.', D ) ) : null
		);
	}

	function Results( props ) {
		var r = props.result;
		var filter = useState( 'all' );
		var showIgnored = useState( false );
		var postId = useSelect( function ( s ) {
			return s( 'core/editor' ).getCurrentPostId();
		}, [] );
		var isNew = useSelect( function ( s ) {
			return s( 'core/editor' ).isEditedPostNew();
		}, [] );

		if ( ! r ) {
			return null;
		}
		var issues = r.issues.filter( function ( i ) {
			return ( showIgnored[ 0 ] || ! i.ignored ) && ( filter[ 0 ] === 'all' || i.severity === filter[ 0 ] );
		} );
		var order = { error: 0, warning: 1, notice: 2 };
		issues.sort( function ( a, b ) {
			return order[ a.severity ] - order[ b.severity ];
		} );
		var total = r.counts.error + r.counts.warning + r.counts.notice;

		return el(
			Fragment,
			null,
			el(
				'div',
				{ className: 'nvaa-ed-summary' },
				el( Score, { score: r.score } ),
				el(
					'div',
					null,
					el( 'p', { className: 'nvaa-ed-summary__title' }, total ? sprintf( _n( '%d problem found', '%d problems found', total, D ), total ) : __( 'No problems found', D ) ),
					el(
						'div',
						{ className: 'nvaa-ed-filters', role: 'group', 'aria-label': __( 'Filter by severity', D ) },
						[ 'all', 'error', 'warning', 'notice' ].map( function ( k ) {
							var n = k === 'all' ? total : r.counts[ k ];
							return el(
								'button',
								{
									key: k,
									type: 'button',
									className: 'nvaa-ed-filter is-' + k + ( filter[ 0 ] === k ? ' is-on' : '' ),
									'aria-pressed': filter[ 0 ] === k,
									onClick: function () {
										filter[ 1 ]( k );
									},
								},
								( k === 'all' ? __( 'All', D ) : SEV[ k ] ) + ' ' + n
							);
						} )
					)
				)
			),
			r.ignored
				? el(
						'div',
						{ className: 'nvaa-ed-ignored' },
						el( ToggleControl, {
							label: sprintf( _n( 'Show %d ignored', 'Show %d ignored', r.ignored, D ), r.ignored ),
							checked: showIgnored[ 0 ],
							onChange: showIgnored[ 1 ],
							__nextHasNoMarginBottom: true,
						} )
				  )
				: null,
			issues.length
				? el(
						'ul',
						{ className: 'nvaa-ed-issues' },
						issues.map( function ( i, n ) {
							return el( Issue, { key: ( i.fp || '' ) + n, issue: i, postId: isNew ? 0 : postId } );
						} )
				  )
				: el( 'p', { className: 'nvaa-ed-clean' }, total ? __( 'Nothing in this filter.', D ) : __( 'Nice work. Automated checks cannot catch everything, so also try the page with a keyboard.', D ) )
		);
	}

	function useLiveCheck( enabled ) {
		var content = useSelect( function ( s ) {
			return s( 'core/editor' ).getEditedPostContent();
		}, [] );
		var first = useRef( true );
		useEffect(
			function () {
				if ( ! enabled ) {
					return;
				}
				var t = setTimeout(
					function () {
						runCheck();
					},
					first.current ? 300 : 1500
				);
				first.current = false;
				return function () {
					clearTimeout( t );
				};
			},
			[ content, enabled ]
		);
	}

	var LIVE_KEY = 'nvaa-live-check';
	function readLive() {
		try {
			return window.localStorage.getItem( LIVE_KEY ) !== '0';
		} catch ( e ) {
			return true;
		}
	}

	function Sidebar() {
		var check = useCheck();
		var live = useState( readLive() );
		useLiveCheck( live[ 0 ] );

		function setLive( v ) {
			live[ 1 ]( v );
			try {
				window.localStorage.setItem( LIVE_KEY, v ? '1' : '0' );
			} catch ( e ) {}
		}

		return el(
			Fragment,
			null,
			el(
				PanelBody,
				{ className: 'nvaa-ed' },
				el( 'p', { className: 'nvaa-ed-intro' }, __( 'Checks this content, including unsaved changes, for common WCAG 2.2 problems.', D ) ),
				el( ToggleControl, { label: __( 'Check while I type', D ), checked: live[ 0 ], onChange: setLive, __nextHasNoMarginBottom: true } ),
				el(
					'div',
					{ className: 'nvaa-ed-run' },
					el( Button, { variant: 'secondary', onClick: runCheck, isBusy: check.busy, disabled: check.busy }, check.result ? __( 'Check again', D ) : __( 'Check now', D ) ),
					check.busy ? el( Spinner ) : null
				),
				check.error ? el( Notice, { status: 'error', isDismissible: false }, check.error ) : null
			),
			el( Results, { result: check.result } ),
			el(
				'div',
				{ className: 'nvaa-ed-foot' },
				el( 'a', { href: config.reportUrl }, __( 'Open the site report', D ) )
			)
		);
	}

	function StatusInfo() {
		var check = useCheck();
		var r = check.result;
		function show() {
			var editPost = select( 'core/edit-post' ) ? dispatch( 'core/edit-post' ) : null;
			if ( editPost && editPost.openGeneralSidebar ) {
				editPost.openGeneralSidebar( SIDEBAR );
				return;
			}
			var iface = dispatch( 'core/interface' );
			if ( iface && iface.enableComplementaryArea ) {
				iface.enableComplementaryArea( 'core', SIDEBAR );
			}
		}
		if ( ! PluginPostStatusInfo ) {
			return null;
		}
		return el(
			PluginPostStatusInfo,
			{ className: 'nvaa-ed-status' },
			el( 'span', null, __( 'Accessibility', D ) ),
			el(
				Button,
				{ variant: 'tertiary', size: 'compact', onClick: show, className: 'nvaa-ed-status__btn is-' + grade( r ? r.score : null ) },
				r ? sprintf( __( '%1$d · %2$d errors', D ), r.score, r.counts.error ) : __( 'Check', D )
			)
		);
	}

	// Mounted only while the pre-publish panel is on screen, so the lock
	// never blocks saving drafts.
	function PrePublishBody() {
		var check = useCheck();
		var lock = useDispatch( 'core/editor' );
		var r = check.result;
		var gate = config.gate || 'warn';
		var errors = r ? r.counts.error : 0;

		useEffect( function () {
			runCheck();
		}, [] );

		useEffect(
			function () {
				if ( gate !== 'block' ) {
					return;
				}
				if ( errors > 0 ) {
					lock.lockPostSaving( 'nvaa-gate' );
				} else {
					lock.unlockPostSaving( 'nvaa-gate' );
				}
				return function () {
					lock.unlockPostSaving( 'nvaa-gate' );
				};
			},
			[ errors, gate ]
		);

		return el(
			Fragment,
			null,
			check.busy && ! r ? el( Spinner ) : null,
			r && errors && gate === 'block'
				? el( Notice, { status: 'error', isDismissible: false }, __( 'Your site requires errors to be fixed or ignored before publishing.', D ) )
				: null,
			r ? el( Results, { result: r } ) : null
		);
	}

	function PrePublish() {
		var check = useCheck();
		var r = check.result;
		var gate = config.gate || 'warn';
		var errors = r ? r.counts.error : 0;

		if ( gate === 'off' ) {
			return null;
		}

		var title = ! r
			? __( 'Accessibility', D )
			: errors
			? sprintf( _n( 'Accessibility: %d error', 'Accessibility: %d errors', errors, D ), errors )
			: sprintf( __( 'Accessibility: %d / 100', D ), r.score );

		return el(
			PluginPrePublishPanel,
			{ title: title, initialOpen: true, className: 'nvaa-ed-prepublish' },
			el( PrePublishBody )
		);
	}

	/* ---------------- Search preview ---------------- */

	var SEO = config.seo || {};
	var META_T = '_nvaa_seo_title';
	var META_D = '_nvaa_seo_description';
	var META_N = '_nvaa_seo_noindex';

	function plain( html ) {
		// DOMParser documents never load images or run handlers.
		var d = new window.DOMParser().parseFromString( '<body>' + String( html || '' ).replace( /<!--[\s\S]*?-->/g, ' ' ) + '</body>', 'text/html' ).body;
		Array.prototype.forEach.call( d.querySelectorAll( 'script,style,figcaption' ), function ( n ) {
			n.remove();
		} );
		return ( d.textContent || '' ).replace( /\s+/g, ' ' ).trim();
	}
	function clip( t, n ) {
		t = String( t || '' );
		if ( t.length <= n ) {
			return t;
		}
		var c = t.slice( 0, n );
		var sp = c.lastIndexOf( ' ' );
		return ( sp > n * 0.6 ? c.slice( 0, sp ) : c ).replace( /[\s,;:.\-–—]+$/, '' ) + '…';
	}
	function Meter( props ) {
		var len = props.value.length;
		var ok = len >= props.min && len <= props.max;
		var pct = Math.min( 100, Math.round( ( len / props.max ) * 100 ) );
		var cls = ! len ? 'none' : ok ? 'good' : len > props.max ? 'poor' : 'fair';
		return el(
			'div',
			{ className: 'nvaa-seo-meter is-' + cls },
			el( 'span', { className: 'nvaa-seo-meter__bar', 'aria-hidden': 'true' }, el( 'i', { style: { width: pct + '%' } } ) ),
			el( 'span', { className: 'nvaa-seo-meter__txt' }, sprintf( __( '%1$d / %2$d characters', D ), len, props.max ), props.auto ? ' · ' + __( 'generated', D ) : '' )
		);
	}

	function SearchPanel() {
		var data = useSelect( function ( s ) {
			var ed = s( 'core/editor' );
			var media = ed.getEditedPostAttribute( 'featured_media' );
			var img = media && s( 'core' ).getMedia ? s( 'core' ).getMedia( media ) : null;
			return {
				meta: ed.getEditedPostAttribute( 'meta' ) || {},
				title: ed.getEditedPostAttribute( 'title' ) || '',
				password: ed.getEditedPostAttribute( 'password' ) || '',
				excerpt: ed.getEditedPostAttribute( 'excerpt' ) || '',
				content: ed.getEditedPostContent(),
				link: ed.getPermalink ? ed.getPermalink() : ed.getEditedPostAttribute( 'link' ),
				image: img ? ( img.media_details && img.media_details.sizes && img.media_details.sizes.medium_large ? img.media_details.sizes.medium_large.source_url : img.source_url ) : '',
			};
		}, [] );
		var editPost = useDispatch( 'core/editor' ).editPost;
		var mode = useState( 'google' );

		if ( ! ( META_T in data.meta ) ) {
			return null;
		}
		function set( k, v ) {
			var m = {};
			m[ k ] = v;
			editPost( { meta: m } );
		}

		var custom = data.meta[ META_T ] || '';
		var desc = data.meta[ META_D ] || '';
		var defTitle = ( plain( data.title ) || __( '(no title)', D ) ) + ' ' + ( SEO.sep || '–' ) + ' ' + ( SEO.siteName || '' );
		// Nothing is generated for password-protected posts.
		var autoDesc = data.password ? '' : clip( plain( data.excerpt ) || plain( data.content ), 155 );
		var shownTitle = custom || defTitle;
		var shownDesc = desc || autoDesc;
		var url = data.link || SEO.homeUrl || '';
		var host = '';
		var path = [];
		try {
			var u = new URL( url );
			host = u.hostname.replace( /^www\./, '' );
			path = u.pathname.split( '/' ).filter( Boolean );
		} catch ( e ) {}

		var preview =
			mode[ 0 ] === 'google'
				? el(
						'div',
						{ className: 'nvaa-serp', role: 'group', 'aria-label': __( 'Search result preview', D ) },
						el(
							'div',
							{ className: 'nvaa-serp__site' },
							SEO.siteIcon ? el( 'img', { src: SEO.siteIcon, alt: '' } ) : el( 'span', { className: 'nvaa-serp__fav', 'aria-hidden': 'true' }, ( SEO.siteName || host || '?' ).charAt( 0 ) ),
							el( 'span', null, el( 'b', null, SEO.siteName || host ), el( 'small', null, [ 'https://' + host ].concat( path ).join( ' › ' ) ) )
						),
						el( 'div', { className: 'nvaa-serp__t' }, clip( shownTitle, 60 ) ),
						el( 'div', { className: 'nvaa-serp__d' }, clip( shownDesc, 160 ) || __( 'Write a description so search engines do not pick random text.', D ) )
				  )
				: el(
						'div',
						{ className: 'nvaa-card', role: 'group', 'aria-label': __( 'Social card preview', D ) },
						data.image ? el( 'img', { className: 'nvaa-card__img', src: data.image, alt: '' } ) : el( 'div', { className: 'nvaa-card__img is-none' }, __( 'Set a featured image to get a large picture when shared.', D ) ),
						el( 'div', { className: 'nvaa-card__b' }, el( 'small', null, host.toUpperCase() ), el( 'b', null, clip( custom || plain( data.title ), 90 ) ), el( 'span', null, clip( shownDesc, 120 ) ) )
				  );

		return el(
			PluginDocumentSettingPanel,
			{ name: 'nvaa-search', title: __( 'Search & social', D ), className: 'nvaa-seo-panel', icon: 'search' },
			! SEO.active
				? el(
						Notice,
						{ status: SEO.conflict ? 'info' : 'warning', isDismissible: false },
						SEO.conflict
							? sprintf( __( '%s handles search output on this site. These fields are kept but not printed.', D ), SEO.conflict )
							: __( 'Search & social output is off, so these fields are saved but not printed yet. Turn it on in Access Audit → Search & social.', D )
				  )
				: null,
			el(
				'div',
				{ className: 'nvaa-seo-switch', role: 'group', 'aria-label': __( 'Preview', D ) },
				[
					[ 'google', __( 'Search', D ) ],
					[ 'social', __( 'Social', D ) ],
				].map( function ( o ) {
					return el( Button, { key: o[ 0 ], size: 'compact', variant: mode[ 0 ] === o[ 0 ] ? 'primary' : 'tertiary', 'aria-pressed': mode[ 0 ] === o[ 0 ], onClick: function () { mode[ 1 ]( o[ 0 ] ); } }, o[ 1 ] );
				} )
			),
			preview,
			el( TextControl, { label: __( 'Search title', D ), value: custom, placeholder: defTitle, onChange: function ( v ) { set( META_T, v ); }, help: __( 'Leave empty to use the post title and site name.', D ), __nextHasNoMarginBottom: true, __next40pxDefaultSize: true } ),
			el( Meter, { value: shownTitle, min: 15, max: 60, auto: ! custom } ),
			el( TextareaControl, { label: __( 'Meta description', D ), value: desc, placeholder: autoDesc, rows: 4, onChange: function ( v ) { set( META_D, v ); }, help: data.password ? __( 'This page has a password, so nothing is taken from its content. Text you write here is public.', D ) : __( 'One or two sentences that make people want to click. Empty uses the excerpt or the opening text.', D ), __nextHasNoMarginBottom: true } ),
			el( Meter, { value: shownDesc, min: 50, max: 160, auto: ! desc } ),
			el( ToggleControl, { label: __( 'Hide from search results', D ), help: data.meta[ META_N ] ? __( 'Search engines are asked not to list this page, and it leaves the sitemap.', D ) : null, checked: !! data.meta[ META_N ], onChange: function ( v ) { set( META_N, v ); }, __nextHasNoMarginBottom: true } )
		);
	}

	registerPlugin( 'nvaa-search', {
		icon: 'search',
		render: function () {
			return PluginDocumentSettingPanel ? el( SearchPanel ) : null;
		},
	} );

	registerPlugin( 'nvaa-sidebar', {
		icon: 'universal-access-alt',
		render: function () {
			return el(
				Fragment,
				null,
				PluginSidebarMoreMenuItem ? el( PluginSidebarMoreMenuItem, { target: 'nvaa-sidebar', icon: 'universal-access-alt' }, __( 'Accessibility check', D ) ) : null,
				el( PluginSidebar, { name: 'nvaa-sidebar', title: __( 'Accessibility', D ), icon: 'universal-access-alt' }, el( Sidebar ) ),
				el( StatusInfo ),
				PluginPrePublishPanel ? el( PrePublish ) : null
			);
		},
	} );
} )( window.wp, window.nvaaEditor );
