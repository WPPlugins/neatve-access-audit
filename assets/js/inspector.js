/**
 * Neatve Access Audit – on-page inspector.
 *
 * Opens from the admin toolbar ("Check this page") on the front end and
 * checks the page as the visitor sees it: real colours, real layout,
 * theme header and footer included. Everything lives in a shadow root so
 * the theme cannot restyle the panel and the panel cannot restyle the
 * theme.
 *
 * @package NeatveAccessAudit
 */
( function ( win, doc, config ) {
	'use strict';

	if ( ! win.nvaaEngine || win.__nvaaInspector ) {
		return;
	}
	win.__nvaaInspector = true;
	config = config || {};

	var engine = win.nvaaEngine;
	var i18n = win.wp && win.wp.i18n;
	var D = 'neatve-access-audit';
	function __( s ) {
		return i18n ? i18n.__( s, D ) : s;
	}
	function sprintf( s ) {
		var args = Array.prototype.slice.call( arguments, 1 );
		var i = 0;
		return s.replace( /%(\d\$)?[sd]/g, function ( m, pos ) {
			return String( pos ? args[ parseInt( pos, 10 ) - 1 ] : args[ i++ ] );
		} );
	}

	var STORE_KEY = 'nvaa-inspector';
	var SEV = { error: __( 'Errors' ), warning: __( 'Warnings' ), notice: __( 'Notices' ) };
	var SEV_ONE = { error: __( 'Error' ), warning: __( 'Warning' ), notice: __( 'Notice' ) };

	var SIMS = [
		{ id: '', label: __( 'Normal vision' ) },
		{ id: 'protanopia', label: __( 'Protanopia (no red)' ), matrix: '0.567 0.433 0 0 0 0.558 0.442 0 0 0 0 0.242 0.758 0 0 0 0 0 1 0' },
		{ id: 'deuteranopia', label: __( 'Deuteranopia (no green)' ), matrix: '0.625 0.375 0 0 0 0.7 0.3 0 0 0 0 0.3 0.7 0 0 0 0 0 1 0' },
		{ id: 'tritanopia', label: __( 'Tritanopia (no blue)' ), matrix: '0.95 0.05 0 0 0 0 0.433 0.567 0 0 0 0.475 0.525 0 0 0 0 0 1 0' },
		{ id: 'achromatopsia', label: __( 'Achromatopsia (no colour)' ), matrix: '0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0 0 0 1 0' },
		{ id: 'blur', label: __( 'Blurred vision' ), css: 'blur(2.5px)' },
		{ id: 'cataract', label: __( 'Low contrast (cataract)' ), css: 'contrast(0.55) brightness(1.15) blur(0.8px)' },
	];

	/* ---------------------------------------------------------------- */
	/* Tiny DOM helper (text only, never innerHTML with page data)        */
	/* ---------------------------------------------------------------- */

	function h( tag, attrs ) {
		var n = doc.createElement( tag );
		if ( attrs ) {
			Object.keys( attrs ).forEach( function ( k ) {
				var v = attrs[ k ];
				if ( v === null || v === undefined || v === false ) {
					return;
				}
				if ( k === 'class' ) {
					n.className = v;
				} else if ( k === 'text' ) {
					n.textContent = v;
				} else if ( k.slice( 0, 2 ) === 'on' ) {
					n.addEventListener( k.slice( 2 ), v );
				} else if ( k === 'style' ) {
					n.style.cssText = v;
				} else {
					n.setAttribute( k, v === true ? '' : v );
				}
			} );
		}
		for ( var i = 2; i < arguments.length; i++ ) {
			append( n, arguments[ i ] );
		}
		return n;
	}
	function append( n, c ) {
		if ( c === null || c === undefined || c === false ) {
			return;
		}
		if ( Array.isArray( c ) ) {
			c.forEach( function ( x ) {
				append( n, x );
			} );
		} else if ( typeof c === 'string' || typeof c === 'number' ) {
			n.appendChild( doc.createTextNode( String( c ) ) );
		} else {
			n.appendChild( c );
		}
	}
	function svg( tag, attrs ) {
		var n = doc.createElementNS( 'http://www.w3.org/2000/svg', tag );
		Object.keys( attrs || {} ).forEach( function ( k ) {
			n.setAttribute( k, attrs[ k ] );
		} );
		for ( var i = 2; i < arguments.length; i++ ) {
			if ( arguments[ i ] ) {
				n.appendChild( arguments[ i ] );
			}
		}
		return n;
	}

	function load() {
		try {
			return JSON.parse( win.sessionStorage.getItem( STORE_KEY ) || '{}' ) || {};
		} catch ( e ) {
			return {};
		}
	}
	function persist() {
		try {
			win.sessionStorage.setItem( STORE_KEY, JSON.stringify( { open: state.open, tab: state.tab, side: state.side, markers: state.markers, sim: state.sim, spacing: state.spacing } ) );
		} catch ( e ) {}
	}

	/* ---------------------------------------------------------------- */
	/* State                                                             */
	/* ---------------------------------------------------------------- */

	var saved = load();
	var state = {
		open: false,
		tab: saved.tab || 'issues',
		side: saved.side || 'right',
		markers: saved.markers !== false,
		sim: saved.sim || '',
		spacing: !! saved.spacing,
		bigText: false,
		altText: false,
		tabMap: false,
		filter: '',
		result: null,
		active: null,
		focusIndex: -1,
		order: [],
	};

	var host;
	var root;
	var panel;
	var layer;
	var body;
	var scoreEl;
	var tabsEl;
	var raf = 0;

	/* ---------------------------------------------------------------- */
	/* Styles (inside the shadow root)                                   */
	/* ---------------------------------------------------------------- */

	var CSS = [
		':host{all:initial}',
		'*{box-sizing:border-box}',
		'.p{position:fixed;top:calc(var(--top,0px) + 12px);bottom:12px;width:392px;max-width:calc(100vw - 24px);z-index:2147483646;display:flex;flex-direction:column;background:#fff;color:#1e1e1e;border-radius:14px;box-shadow:0 24px 64px rgba(15,23,42,.28),0 2px 6px rgba(15,23,42,.12);font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif;overflow:hidden}','.p.anim{animation:in .22s ease-out}',
		'.p.right{right:12px}.p.left{left:12px}',
		'@keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
		'.hd{display:flex;align-items:center;gap:12px;padding:14px 14px 12px;background:linear-gradient(135deg,#1d2b64 0%,#3858e9 100%);color:#fff}',
		'.hd h2{margin:0;font-size:15px;font-weight:650;letter-spacing:.01em}',
		'.hd p{margin:2px 0 0;font-size:12px;opacity:.85;max-width:190px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
		'.hd .grow{flex:1;min-width:0}',
		'.ring{flex:none;position:relative;width:48px;height:48px}',
		'.ring b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:15px}',
		'.ib{all:unset;cursor:pointer;width:30px;height:30px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;color:inherit;font-size:16px}',
		'.ib:hover{background:rgba(255,255,255,.16)}',
		'.ib:focus-visible,button:focus-visible,a:focus-visible,input:focus-visible,label:focus-within{outline:2px solid #3858e9;outline-offset:2px}',
		'.hd .ib:focus-visible{outline-color:#fff}',
		'.counts{display:flex;gap:6px;padding:10px 14px;border-bottom:1px solid #e5e7eb;background:#f8fafc}',
		'.chip{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;border:1px solid #d0d5dd;background:#fff;font-size:12px;font-weight:550}',
		'.chip[aria-pressed="true"]{background:#1e1e1e;border-color:#1e1e1e;color:#fff}',
		'.dot{width:8px;height:8px;border-radius:50%;flex:none}',
		'.dot.error{background:#d63638}.dot.warning{background:#dba617}.dot.notice{background:#3858e9}',
		'.tabs{display:flex;border-bottom:1px solid #e5e7eb;padding:0 8px}',
		'.tab{all:unset;cursor:pointer;padding:10px 10px 9px;font-weight:550;color:#50575e;border-bottom:2px solid transparent;font-size:12.5px}',
		'.tab[aria-selected="true"]{color:#1d2b64;border-color:#3858e9}',
		'.body{flex:1;overflow:auto;padding:12px 14px 16px;overscroll-behavior:contain}',
		'.ft{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:10px 14px;border-top:1px solid #e5e7eb;background:#f8fafc}',
		'.btn{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;border:1px solid #c3c4c7;background:#fff;font-weight:550;font-size:12px}',
		'.btn:hover{border-color:#3858e9;color:#1d2b64}',
		'.btn.pri{background:#3858e9;border-color:#3858e9;color:#fff}',
		'.btn.pri:hover{background:#2145e6;color:#fff}',
		'a{color:#2145e6}',
		'.grp{border:1px solid #e5e7eb;border-radius:10px;margin:0 0 8px;overflow:hidden}',
		'.grp>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;padding:9px 10px;font-weight:600}',
		'.grp>summary::-webkit-details-marker{display:none}',
		'.grp>summary:hover{background:#f6f7f7}',
		'.grp>summary .n{margin-left:auto;font-weight:600;font-size:11px;padding:1px 8px;border-radius:999px;background:#f0f0f1;color:#3c434a}',
		'.grp>summary:after{content:"";width:6px;height:6px;border-right:2px solid #8c8f94;border-bottom:2px solid #8c8f94;transform:rotate(-45deg);transition:transform .15s;margin-left:4px}',
		'.grp[open]>summary:after{transform:rotate(45deg)}',
		'.help{margin:0;padding:0 10px 8px 26px;color:#50575e;font-size:12px}',
		'.help a{font-weight:550}',
		'.it{all:unset;cursor:pointer;display:block;width:100%;padding:8px 10px 8px 26px;border-top:1px solid #f0f0f1;font-size:12px}',
		'.it:hover,.it.on{background:#eef2ff}',
		'.it code{display:block;font:11px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#3c434a;white-space:pre-wrap;word-break:break-all;max-height:3em;overflow:hidden}',
		'.it .d{display:block;color:#1e1e1e;font-weight:550;margin-bottom:2px}',
		'.sw{display:inline-flex;align-items:center;gap:4px;margin-right:6px}',
		'.sw i{display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid rgba(0,0,0,.2)}',
		'.empty{text-align:center;padding:28px 10px;color:#50575e}',
		'.empty b{display:block;font-size:28px;margin-bottom:6px}',
		'.sec{margin:0 0 16px}',
		'.sec h3{margin:0 0 8px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#50575e}',
		'.ol{list-style:none;margin:0;padding:0}',
		'.ol li{margin:0}',
		'.ol button{all:unset;cursor:pointer;display:flex;gap:8px;align-items:baseline;width:100%;padding:4px 6px;border-radius:6px}',
		'.ol button:hover{background:#f0f6fc}',
		'.lv{flex:none;font:600 10px/1 ui-monospace,Menlo,monospace;padding:3px 5px;border-radius:4px;background:#e0e7ff;color:#1d2b64}',
		'.ol .bad .lv{background:#fde8e8;color:#8a1f11}',
		'.ol .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
		'.muted{color:#646970}',
		'.opt{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border:1px solid #e5e7eb;border-radius:10px;margin:0 0 6px;cursor:pointer}',
		'.opt:hover{border-color:#3858e9}',
		'.opt input{margin:2px 0 0;accent-color:#3858e9}',
		'.opt small{display:block;color:#646970}',
		'.row{display:flex;gap:8px;align-items:center;margin:0 0 10px}',
		'.kbd{font:11px ui-monospace,Menlo,monospace;padding:1px 5px;border:1px solid #c3c4c7;border-bottom-width:2px;border-radius:4px;background:#fff}',
		'.layer{position:fixed;inset:0;pointer-events:none;z-index:2147483645}',
		'.pin{position:fixed;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;color:#fff;font:700 10px/20px sans-serif;text-align:center;box-shadow:0 0 0 2px #fff,0 2px 6px rgba(0,0,0,.35);pointer-events:auto;cursor:pointer}',
		'.pin.error{background:#d63638}.pin.warning{background:#b26200}.pin.notice{background:#3858e9}',
		'.box{position:fixed;border:2px solid #d63638;border-radius:4px;box-shadow:0 0 0 4000px rgba(15,23,42,.35);transition:all .2s ease}',
		'.box span{position:absolute;left:-2px;bottom:100%;margin-bottom:4px;background:#1e1e1e;color:#fff;font:600 11px/1.3 sans-serif;padding:4px 7px;border-radius:5px;white-space:nowrap;max-width:320px;overflow:hidden;text-overflow:ellipsis}',
		'.tabn{position:fixed;min-width:22px;height:22px;margin:-11px 0 0 -11px;padding:0 5px;border-radius:11px;background:#1d2b64;color:#fff;font:700 11px/22px sans-serif;text-align:center;box-shadow:0 0 0 2px #fff}',
		'.tabn.bad{background:#d63638}',
		'.alt{position:fixed;max-width:260px;background:rgba(30,30,30,.92);color:#fff;font:12px/1.35 sans-serif;padding:4px 7px;border-radius:5px}',
		'.alt.none{background:#d63638}',
		'.alt.dec{background:#646970}',
		'.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}',
		'.seo-score{display:flex;flex-direction:column;gap:6px;margin:0 0 14px;font-size:12px;color:#50575e}',
		'.seo-score b{font-size:18px;color:#1e1e1e}',
		'.seo-bar{height:8px;border-radius:999px;background:#eef0f3;overflow:hidden}',
		'.seo-bar i{display:block;height:100%;border-radius:inherit;transition:width .4s ease}',
		'.serp{border:1px solid #e5e7eb;border-radius:12px;padding:12px 14px;font-family:Arial,sans-serif;background:#fff}',
		'.serp-site{display:flex;gap:10px;align-items:center;margin:0 0 6px}',
		'.serp-site img,.serp-fav{width:26px;height:26px;border-radius:50%;padding:4px;background:#f1f3f4;object-fit:contain;flex:none}',
		'.serp-fav{display:inline-flex;align-items:center;justify-content:center;font:700 12px sans-serif;color:#3c4043;padding:0}',
		'.serp-site span{display:flex;flex-direction:column;min-width:0}',
		'.serp-site b{font-size:13px;font-weight:400;color:#202124}',
		'.serp-site small{font-size:11.5px;color:#4d5156;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
		'.serp-t{font-size:18px;line-height:1.3;color:#1a0dab;margin:0 0 4px}',
		'.serp-d{font-size:13px;line-height:1.55;color:#4d5156}',
		'.serp-d.none{font-style:italic;color:#b32d2e}',
		'.card{border:1px solid #dadde1;border-radius:12px;overflow:hidden;background:#f0f2f5}',
		'.card-img{display:block;width:100%;aspect-ratio:1.91/1;object-fit:cover;background:#e4e6eb}',
		'.card-img.none{display:flex;align-items:center;justify-content:center;color:#65676b;font-size:12px}',
		'.card-b{padding:9px 12px 11px;display:flex;flex-direction:column;gap:2px}',
		'.card-b small{font-size:11px;color:#65676b;letter-spacing:.02em}',
		'.card-b b{font-size:14px;color:#050505;line-height:1.3}',
		'.card-b span{font-size:12px;color:#65676b;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
		'.chk{list-style:none;margin:0;padding:0;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden}',
		'.chk li{display:flex;gap:10px;padding:9px 10px;border-top:1px solid #f0f0f1}',
		'.chk li:first-child{border-top:0}',
		'.chk strong{display:block;font-weight:600}',
		'.chk code{display:block;font:11px/1.45 ui-monospace,Menlo,monospace;color:#50575e;word-break:break-all;margin-top:2px}',
		'.chk p{margin:4px 0 0;color:#50575e;font-size:12px}',
		'.ico{flex:none;width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font:700 11px/1 sans-serif;color:#fff}',
		'.is-pass .ico{background:#00a32a}.is-warn .ico{background:#dba617}.is-fail .ico{background:#d63638}.is-info .ico{background:#3858e9}',
		'.facts{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:12px}',
		'.facts dt{color:#646970}.facts dd{margin:0;word-break:break-all}',
		'@media (prefers-reduced-motion:reduce){.p.anim{animation:none}.box{transition:none}}',
		'@media (max-width:600px){.p{width:auto;left:8px!important;right:8px!important;top:auto;height:60vh}}',
		'@media print{.p,.layer{display:none}}',
	].join( '' );

	/* ---------------------------------------------------------------- */
	/* Mount                                                             */
	/* ---------------------------------------------------------------- */

	function mount() {
		if ( host ) {
			return;
		}
		host = h( 'div', { id: 'nvaa-inspector-host' } );
		doc.body.appendChild( host );
		root = host.attachShadow ? host.attachShadow( { mode: 'open' } ) : host;
		root.appendChild( h( 'style', { text: CSS } ) );
		layer = h( 'div', { class: 'layer', 'aria-hidden': 'true' } );
		root.appendChild( layer );

		var bar = doc.getElementById( 'wpadminbar' );
		var top = bar && win.getComputedStyle( bar ).position === 'fixed' ? bar.offsetHeight : 0;
		host.style.setProperty( '--top', top + 'px' );

		win.addEventListener( 'scroll', schedule, { passive: true } );
		win.addEventListener( 'resize', schedule );
		doc.addEventListener( 'keydown', onKey, true );
	}

	function onKey( e ) {
		if ( e.key === 'Escape' && state.open && state.active ) {
			state.active = null;
			renderLayer();
			return;
		}
		if ( e.altKey && e.shiftKey && ( e.key === 'A' || e.key === 'a' || e.code === 'KeyA' ) ) {
			e.preventDefault();
			toggle();
		}
	}

	function open() {
		mount();
		state.open = true;
		persist();
		applySim();
		analyse();
		renderPanel();
		var bar = doc.querySelector( '#wp-admin-bar-nvaa-inspect > a' );
		if ( bar ) {
			bar.setAttribute( 'aria-expanded', 'true' );
		}
	}

	function close() {
		state.open = false;
		state.active = null;
		state.tabMap = false;
		state.altText = false;
		persist();
		if ( panel ) {
			panel.remove();
			panel = null;
		}
		layer && ( layer.textContent = '' );
		clearSim();
		var bar = doc.querySelector( '#wp-admin-bar-nvaa-inspect > a' );
		if ( bar ) {
			bar.setAttribute( 'aria-expanded', 'false' );
			bar.focus();
		}
	}

	function toggle() {
		if ( state.open ) {
			close();
		} else {
			open();
		}
	}

	function analyse() {
		var r = engine.run( doc, { live: true, weights: config.weights, disabled: config.disabled || [], vague: config.vague || [] } );
		state.result = r;
		state.order = engine.tabOrder( doc );
		state.seo = win.nvaaSeo ? win.nvaaSeo.run( doc, { url: win.location.href } ) : null;
	}

	/* ---------------------------------------------------------------- */
	/* Panel                                                             */
	/* ---------------------------------------------------------------- */

	function gradeColor( s ) {
		return s >= 90 ? '#68de7c' : s >= 60 ? '#f0c33c' : '#ff8085';
	}

	function ring( score ) {
		var r = 20;
		var c = 2 * Math.PI * r;
		return h(
			'div',
			{ class: 'ring', role: 'img', 'aria-label': sprintf( __( 'Page score: %d out of 100' ), score ) },
			svg(
				'svg',
				{ width: 48, height: 48, viewBox: '0 0 48 48', 'aria-hidden': 'true' },
				svg( 'circle', { cx: 24, cy: 24, r: r, fill: 'none', stroke: 'rgba(255,255,255,.22)', 'stroke-width': 5 } ),
				svg( 'circle', { cx: 24, cy: 24, r: r, fill: 'none', stroke: gradeColor( score ), 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': c, 'stroke-dashoffset': c * ( 1 - score / 100 ), transform: 'rotate(-90 24 24)' } )
			),
			h( 'b', { 'aria-hidden': 'true', text: String( score ) } )
		);
	}

	function renderPanel() {
		if ( ! state.open ) {
			return;
		}
		var r = state.result;
		var fresh = ! panel;
		if ( panel ) {
			panel.remove();
		}
		panel = h( 'section', { class: 'p ' + state.side + ( fresh ? ' anim' : '' ), role: 'dialog', 'aria-modal': 'false', 'aria-label': __( 'Accessibility check of this page' ) } );

		scoreEl = ring( r.score );
		panel.appendChild(
			h(
				'header',
				{ class: 'hd' },
				scoreEl,
				h( 'div', { class: 'grow' }, h( 'h2', { text: __( 'Page check' ) } ), h( 'p', { text: doc.title || win.location.pathname } ) ),
				h( 'button', { class: 'ib', type: 'button', title: __( 'Check again' ), 'aria-label': __( 'Check again' ), onclick: rerun }, '↻' ),
				h( 'button', { class: 'ib', type: 'button', title: __( 'Move to the other side' ), 'aria-label': __( 'Move to the other side' ), onclick: flip }, state.side === 'right' ? '⇤' : '⇥' ),
				h( 'button', { class: 'ib', type: 'button', title: __( 'Close (Esc)' ), 'aria-label': __( 'Close the page check' ), onclick: close }, '✕' )
			)
		);

		var chips = h( 'div', { class: 'counts', role: 'group', 'aria-label': __( 'Filter by severity' ) } );
		[ 'error', 'warning', 'notice' ].forEach( function ( s ) {
			chips.appendChild(
				h(
					'button',
					{
						class: 'chip',
						type: 'button',
						'aria-pressed': state.filter === s ? 'true' : 'false',
						onclick: function () {
							state.filter = state.filter === s ? '' : s;
							state.tab = 'issues';
							renderPanel();
						},
					},
					h( 'span', { class: 'dot ' + s, 'aria-hidden': 'true' } ),
					r.counts[ s ] + ' ' + ( r.counts[ s ] === 1 ? SEV_ONE[ s ] : SEV[ s ] ).toLowerCase()
				)
			);
		} );
		panel.appendChild( chips );

		var TABS = [
			{ id: 'issues', label: __( 'Issues' ) },
			{ id: 'outline', label: __( 'Outline' ) },
			{ id: 'keyboard', label: __( 'Keyboard' ) },
			{ id: 'simulate', label: __( 'Simulate' ) },
		];
		if ( win.nvaaSeo ) {
			TABS.push( { id: 'search', label: __( 'SEO' ) } );
		}
		tabsEl = h( 'div', { class: 'tabs', role: 'tablist', 'aria-label': __( 'Views' ) } );
		TABS.forEach( function ( t ) {
			tabsEl.appendChild(
				h(
					'button',
					{
						class: 'tab',
						type: 'button',
						role: 'tab',
						id: 'nvaa-t-' + t.id,
						'aria-selected': state.tab === t.id ? 'true' : 'false',
						'aria-controls': 'nvaa-body',
						tabindex: state.tab === t.id ? '0' : '-1',
						onclick: function () {
							state.tab = t.id;
							persist();
							renderPanel();
							var b = root.getElementById ? root.getElementById( 'nvaa-t-' + t.id ) : null;
							b && b.focus();
						},
						onkeydown: function ( e ) {
							var i = TABS.indexOf( t );
							var next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
							if ( next === null ) {
								return;
							}
							e.preventDefault();
							state.tab = TABS[ ( next + TABS.length ) % TABS.length ].id;
							persist();
							renderPanel();
							var b = root.getElementById ? root.getElementById( 'nvaa-t-' + state.tab ) : null;
							b && b.focus();
						},
					},
					t.label
				)
			);
		} );
		panel.appendChild( tabsEl );

		body = h( 'div', { class: 'body', id: 'nvaa-body', role: 'tabpanel', 'aria-labelledby': 'nvaa-t-' + state.tab, tabindex: '0' } );
		if ( state.tab === 'outline' ) {
			renderOutline( body );
		} else if ( state.tab === 'keyboard' ) {
			renderKeyboard( body );
		} else if ( state.tab === 'simulate' ) {
			renderSimulate( body );
		} else if ( state.tab === 'search' && state.seo ) {
			renderSearch( body );
		} else {
			renderIssues( body );
		}
		panel.appendChild( body );

		panel.appendChild(
			h(
				'footer',
				{ class: 'ft' },
				h( 'button', { class: 'btn', type: 'button', onclick: copyReport }, __( 'Copy as text' ) ),
				config.reportUrl ? h( 'a', { class: 'btn pri', href: config.reportUrl }, __( 'Full report' ) ) : null
			)
		);

		root.appendChild( panel );
		renderLayer();
		if ( fresh ) {
			var first = panel.querySelector( '.hd .ib' );
			first && first.focus( { preventScroll: true } );
		}
	}

	function rerun() {
		var keep = state.active;
		layer.textContent = '';
		analyse();
		state.active = keep && state.result.issues.indexOf( keep ) > -1 ? keep : null;
		renderPanel();
	}

	function flip() {
		state.side = state.side === 'right' ? 'left' : 'right';
		persist();
		renderPanel();
	}

	function visibleIssues() {
		return state.result.issues.filter( function ( i ) {
			return ! state.filter || i.severity === state.filter;
		} );
	}

	function renderIssues( c ) {
		var list = visibleIssues();
		c.appendChild(
			h(
				'label',
				{ class: 'row' },
				h( 'input', {
					type: 'checkbox',
					checked: state.markers,
					onchange: function ( e ) {
						state.markers = e.target.checked;
						persist();
						renderLayer();
					},
				} ),
				__( 'Show markers on the page' )
			)
		);
		if ( ! list.length ) {
			c.appendChild( h( 'div', { class: 'empty' }, h( 'b', { 'aria-hidden': 'true', text: '✓' } ), state.filter ? __( 'Nothing at this severity.' ) : __( 'No problems found on this page. Test with a keyboard and a screen reader too.' ) ) );
			return;
		}
		var groups = {};
		var order = [];
		list.forEach( function ( i ) {
			if ( ! groups[ i.rule ] ) {
				groups[ i.rule ] = [];
				order.push( i.rule );
			}
			groups[ i.rule ].push( i );
		} );
		order.forEach( function ( rule ) {
			var items = groups[ rule ];
			var first = items[ 0 ];
			var d = h(
				'details',
				{ class: 'grp', open: order.length <= 4 || items.indexOf( state.active ) > -1 },
				h( 'summary', null, h( 'span', { class: 'dot ' + first.severity, 'aria-hidden': 'true' } ), h( 'span', { text: first.title } ), h( 'span', { class: 'n', text: String( items.length ) } ) ),
				h( 'p', { class: 'help' }, first.help + ' ', h( 'a', { href: engine.understanding( first.wcag ), target: '_blank', rel: 'noopener noreferrer' }, 'WCAG ' + first.wcag + ' ' + first.level ) )
			);
			items.forEach( function ( i ) {
				var detail = i.detail;
				var sw = null;
				if ( i.contrast ) {
					sw = h( 'span', null, h( 'span', { class: 'sw' }, h( 'i', { style: 'background:' + i.contrast.fg } ), i.contrast.fg ), h( 'span', { class: 'sw' }, h( 'i', { style: 'background:' + i.contrast.bg } ), i.contrast.bg ) );
				}
				d.appendChild(
					h(
						'button',
						{
							class: 'it' + ( state.active === i ? ' on' : '' ),
							type: 'button',
							'aria-label': first.title + ( detail ? ': ' + detail : '' ) + '. ' + __( 'Show on page' ),
							onclick: function () {
								select( i );
							},
						},
						detail || sw ? h( 'span', { class: 'd' }, sw, detail ) : null,
						h( 'code', { text: i.snippet } )
					)
				);
			} );
			c.appendChild( d );
		} );
	}

	/* ---------------------------------------------------------------- */
	/* Search & social view                                              */
	/* ---------------------------------------------------------------- */

	var ICON = { pass: '✓', warn: '!', fail: '✕', info: 'i' };
	var STATUS = { pass: __( 'Passed' ), warn: __( 'Improve' ), fail: __( 'Problem' ), info: __( 'Note' ) };

	function renderSearch( c ) {
		var r = state.seo;
		var m = r.meta;
		var host = m.crumbs.host;

		c.appendChild(
			h(
				'div',
				{ class: 'seo-score' },
				h( 'div', { class: 'seo-bar', role: 'img', 'aria-label': sprintf( __( 'Search & social score: %d out of 100' ), r.score ) }, h( 'i', { style: 'width:' + r.score + '%;background:' + ( r.score >= 90 ? '#00a32a' : r.score >= 60 ? '#dba617' : '#d63638' ) } ) ),
				h( 'span', null, h( 'b', { text: String( r.score ) } ), ' / 100 · ', sprintf( __( '%1$d problems, %2$d to improve' ), r.counts.fail, r.counts.warn ) )
			)
		);

		// Search result preview.
		var serp = h(
			'div',
			{ class: 'serp', 'aria-label': __( 'Search result preview' ), role: 'group' },
			h(
				'div',
				{ class: 'serp-site' },
				m.favicon ? h( 'img', { src: m.favicon, alt: '', width: 18, height: 18 } ) : h( 'span', { class: 'serp-fav', 'aria-hidden': 'true', text: ( host || '?' ).charAt( 0 ).toUpperCase() } ),
				h( 'span', null, h( 'b', { text: m.og[ 'og:site_name' ] || host } ), h( 'small', { text: [ m.crumbs.origin ].concat( m.crumbs.path ).join( ' › ' ) } ) )
			),
			h( 'div', { class: 'serp-t', text: cut( m.title || __( '(no title)' ), 60 ) } ),
			h( 'div', { class: 'serp-d' + ( m.description ? '' : ' none' ), text: m.description ? cut( m.description, 160 ) : __( 'No description: the search engine will pick text from the page.' ) } )
		);
		c.appendChild( h( 'div', { class: 'sec' }, h( 'h3', { text: __( 'In search results' ) } ), serp ) );

		// Social card preview.
		var img = m.og[ 'og:image' ] || m.twitter[ 'twitter:image' ];
		var card = h(
			'div',
			{ class: 'card', role: 'group', 'aria-label': __( 'Social card preview' ) },
			img ? h( 'img', { class: 'card-img', src: img, alt: '' } ) : h( 'div', { class: 'card-img none', text: __( 'No share image' ) } ),
			h(
				'div',
				{ class: 'card-b' },
				h( 'small', { text: host.toUpperCase() } ),
				h( 'b', { text: cut( m.og[ 'og:title' ] || m.title || '', 90 ) } ),
				h( 'span', { text: cut( m.og[ 'og:description' ] || m.description || '', 120 ) } )
			)
		);
		c.appendChild( h( 'div', { class: 'sec' }, h( 'h3', { text: __( 'When shared' ) } ), card ) );

		// Checklist.
		Object.keys( win.nvaaSeo.groups ).forEach( function ( g ) {
			var list = r.checks.filter( function ( x ) {
				return x.group === g;
			} );
			if ( ! list.length ) {
				return;
			}
			var ul = h( 'ul', { class: 'chk' } );
			list.forEach( function ( x ) {
				var li = h(
					'li',
					{ class: 'is-' + x.status },
					h( 'span', { class: 'ico', 'aria-hidden': 'true', text: ICON[ x.status ] } ),
					h( 'span', { class: 'sr', text: STATUS[ x.status ] + ': ' } ),
					h( 'div', null, h( 'strong', { text: x.title } ), x.detail ? h( 'code', { text: cut( x.detail, 140 ) } ) : null, x.help && x.status !== 'pass' ? h( 'p', { text: x.help } ) : null )
				);
				ul.appendChild( li );
			} );
			c.appendChild( h( 'div', { class: 'sec' }, h( 'h3', { text: win.nvaaSeo.groups[ g ] } ), ul ) );
		} );

		// Raw facts.
		var facts = [
			[ __( 'Canonical' ), m.canonical || '—' ],
			[ __( 'Robots' ), m.robots || 'index, follow' ],
			[ __( 'Language' ), m.lang || '—' ],
			[ __( 'Structured data' ), m.schema.join( ', ' ) || '—' ],
			[ __( 'Words' ), String( m.words ) ],
			[ __( 'Links' ), sprintf( __( '%1$d internal · %2$d external' ), m.links.internal, m.links.external ) ],
			[ __( 'Images' ), sprintf( __( '%1$d total · %2$d without alt' ), m.images.total, m.images.noAlt ) ],
		];
		var dl = h( 'dl', { class: 'facts' } );
		facts.forEach( function ( f ) {
			dl.appendChild( h( 'dt', { text: f[ 0 ] } ) );
			dl.appendChild( h( 'dd', { text: f[ 1 ] } ) );
		} );
		c.appendChild( h( 'div', { class: 'sec' }, h( 'h3', { text: __( 'Page facts' ) } ), dl ) );

		if ( config.seoUrl ) {
			c.appendChild( h( 'p', null, h( 'a', { href: config.seoUrl, text: __( 'Edit titles and descriptions →' ) } ) ) );
		}
	}

	function cut( s, n ) {
		s = String( s || '' );
		return s.length > n ? s.slice( 0, n - 1 ).replace( /\s+\S*$/, '' ) + '…' : s;
	}

	function renderOutline( c ) {
		var r = state.result;
		var sec = h( 'div', { class: 'sec' }, h( 'h3', { text: __( 'Headings' ) } ) );
		if ( ! r.headings.length ) {
			sec.appendChild( h( 'p', { class: 'muted', text: __( 'This page has no headings.' ) } ) );
		} else {
			var ol = h( 'ul', { class: 'ol' } );
			r.headings.forEach( function ( hd ) {
				ol.appendChild(
					h(
						'li',
						{ class: hd.problem ? 'bad' : '', style: 'padding-left:' + ( hd.level - 1 ) * 14 + 'px' },
						h(
							'button',
							{
								type: 'button',
								onclick: function () {
									focusEl( hd.el, 'H' + hd.level + ( hd.text ? ' · ' + hd.text : '' ) );
								},
							},
							h( 'span', { class: 'lv', text: 'H' + hd.level } ),
							h( 'span', { class: 't', text: hd.text || __( '(empty)' ) } ),
							hd.problem === 'skip' ? h( 'span', { class: 'muted', text: __( 'skipped level' ) } ) : null
						)
					)
				);
			} );
			sec.appendChild( ol );
		}
		c.appendChild( sec );

		var lm = h( 'div', { class: 'sec' }, h( 'h3', { text: __( 'Landmarks' ) } ) );
		if ( ! r.landmarks.length ) {
			lm.appendChild( h( 'p', { class: 'muted', text: __( 'No landmarks. Screen reader users cannot jump between page areas.' ) } ) );
		} else {
			var ul = h( 'ul', { class: 'ol' } );
			r.landmarks.forEach( function ( l ) {
				ul.appendChild(
					h(
						'li',
						null,
						h(
							'button',
							{
								type: 'button',
								onclick: function () {
									focusEl( l.el, l.role + ( l.name ? ' · ' + l.name : '' ) );
								},
							},
							h( 'span', { class: 'lv', text: l.role } ),
							h( 'span', { class: 't', text: l.name || '' } )
						)
					)
				);
			} );
			lm.appendChild( ul );
		}
		c.appendChild( lm );

		var lang = doc.documentElement.getAttribute( 'lang' ) || '—';
		c.appendChild(
			h(
				'div',
				{ class: 'sec' },
				h( 'h3', { text: __( 'Page' ) } ),
				h( 'p', { class: 'muted' }, __( 'Language:' ) + ' ' + lang ),
				h( 'p', { class: 'muted' }, __( 'Title:' ) + ' ' + ( doc.title || '—' ) )
			)
		);
	}

	function renderKeyboard( c ) {
		var order = state.order;
		c.appendChild(
			h(
				'p',
				{ class: 'muted' },
				sprintf( __( '%d elements can receive keyboard focus.' ), order.length ) + ' ',
				__( 'Step through them in order to check that focus moves logically and is always visible.' )
			)
		);
		c.appendChild(
			h(
				'label',
				{ class: 'opt' },
				h( 'input', {
					type: 'checkbox',
					checked: state.tabMap,
					onchange: function ( e ) {
						state.tabMap = e.target.checked;
						renderLayer();
					},
				} ),
				h( 'span', null, h( 'strong', { text: __( 'Show tab order on the page' ) } ), h( 'small', { text: __( 'Numbers each stop and draws the path between them. Red numbers use a positive tabindex.' ) } ) )
			)
		);
		var pos = state.focusIndex;
		c.appendChild(
			h(
				'div',
				{ class: 'row' },
				h( 'button', { class: 'btn', type: 'button', onclick: function () { step( -1 ); } }, '← ' + __( 'Previous' ) ),
				h( 'button', { class: 'btn pri', type: 'button', onclick: function () { step( 1 ); } }, __( 'Next stop' ) + ' →' ),
				h( 'span', { class: 'muted', 'aria-live': 'polite', text: pos > -1 ? sprintf( __( 'Stop %1$d of %2$d' ), pos + 1, order.length ) : '' } )
			)
		);
		var ul = h( 'ol', { class: 'ol' } );
		order.slice( 0, 60 ).forEach( function ( n, idx ) {
			var name = nameOf( n );
			ul.appendChild(
				h(
					'li',
					null,
					h(
						'button',
						{
							type: 'button',
							onclick: function () {
								state.focusIndex = idx;
								focusEl( n, ( idx + 1 ) + ' · ' + name, true );
								renderPanel();
							},
						},
						h( 'span', { class: 'lv', text: String( idx + 1 ) } ),
						h( 'span', { class: 't', text: name || '(' + n.tagName.toLowerCase() + ')' } )
					)
				)
			);
		} );
		c.appendChild( ul );
		if ( order.length > 60 ) {
			c.appendChild( h( 'p', { class: 'muted', text: sprintf( __( 'And %d more.' ), order.length - 60 ) } ) );
		}
		c.appendChild( h( 'p', { class: 'muted' }, __( 'Shortcut to open or close this panel:' ) + ' ', h( 'span', { class: 'kbd', text: 'Alt' } ), ' + ', h( 'span', { class: 'kbd', text: 'Shift' } ), ' + ', h( 'span', { class: 'kbd', text: 'A' } ) ) );
	}

	function nameOf( n ) {
		var t = ( n.getAttribute( 'aria-label' ) || n.textContent || n.getAttribute( 'title' ) || n.getAttribute( 'alt' ) || n.getAttribute( 'placeholder' ) || n.getAttribute( 'name' ) || '' ).replace( /\s+/g, ' ' ).trim();
		if ( ! t ) {
			var img = n.querySelector && n.querySelector( 'img[alt]' );
			t = img ? img.getAttribute( 'alt' ) : '';
		}
		return t.length > 70 ? t.slice( 0, 70 ) + '…' : t;
	}

	function step( dir ) {
		var order = state.order;
		if ( ! order.length ) {
			return;
		}
		state.focusIndex = ( state.focusIndex + dir + order.length ) % order.length;
		var n = order[ state.focusIndex ];
		focusEl( n, ( state.focusIndex + 1 ) + ' · ' + nameOf( n ), true );
		renderPanel();
	}

	function renderSimulate( c ) {
		var sec = h( 'div', { class: 'sec', role: 'radiogroup', 'aria-label': __( 'Vision' ) }, h( 'h3', { text: __( 'Vision' ) } ) );
		SIMS.forEach( function ( s ) {
			sec.appendChild(
				h(
					'label',
					{ class: 'opt' },
					h( 'input', {
						type: 'radio',
						name: 'nvaa-sim',
						checked: state.sim === s.id,
						onchange: function () {
							state.sim = s.id;
							persist();
							applySim();
						},
					} ),
					h( 'span', null, h( 'strong', { text: s.label } ) )
				)
			);
		} );
		c.appendChild( sec );

		var more = h( 'div', { class: 'sec' }, h( 'h3', { text: __( 'Stress tests' ) } ) );
		[
			{ key: 'spacing', label: __( 'Text spacing (WCAG 1.4.12)' ), help: __( 'Line height 1.5, letter spacing 0.12em, word spacing 0.16em. Text must not be cut off or overlap.' ) },
			{ key: 'bigText', label: __( 'Text at 200%' ), help: __( 'Doubles the root font size. Content should reflow without being lost (WCAG 1.4.4).' ) },
			{ key: 'altText', label: __( 'Show alt text on images' ), help: __( 'Labels each image with what a screen reader announces.' ) },
		].forEach( function ( o ) {
			more.appendChild(
				h(
					'label',
					{ class: 'opt' },
					h( 'input', {
						type: 'checkbox',
						checked: !! state[ o.key ],
						onchange: function ( e ) {
							state[ o.key ] = e.target.checked;
							persist();
							applySim();
							renderLayer();
						},
					} ),
					h( 'span', null, h( 'strong', { text: o.label } ), h( 'small', { text: o.help } ) )
				)
			);
		} );
		c.appendChild( more );
	}

	/* ---------------------------------------------------------------- */
	/* Simulation                                                        */
	/* ---------------------------------------------------------------- */

	function applySim() {
		var s = doc.getElementById( 'nvaa-sim-style' );
		if ( ! s ) {
			s = h( 'style', { id: 'nvaa-sim-style' } );
			doc.head.appendChild( s );
		}
		if ( ! doc.getElementById( 'nvaa-sim-svg' ) ) {
			var defs = svg( 'defs' );
			SIMS.forEach( function ( x ) {
				if ( x.matrix ) {
					defs.appendChild( svg( 'filter', { id: 'nvaa-f-' + x.id, 'color-interpolation-filters': 'linearRGB' }, svg( 'feColorMatrix', { type: 'matrix', values: x.matrix } ) ) );
				}
			} );
			var holder = svg( 'svg', { id: 'nvaa-sim-svg', width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false', style: 'position:absolute;width:0;height:0;overflow:hidden' }, defs );
			doc.body.appendChild( holder );
		}
		var targets = 'body > *:not(#nvaa-inspector-host):not(#nvaa-sim-svg):not(#wpadminbar)';
		var css = '';
		var sim = SIMS.filter( function ( x ) {
			return x.id === state.sim;
		} )[ 0 ];
		if ( sim && sim.id ) {
			css += targets + '{filter:' + ( sim.matrix ? 'url(#nvaa-f-' + sim.id + ')' : sim.css ) + '!important}';
		}
		if ( state.spacing ) {
			css += targets + ',' + targets + ' *{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}' + targets + ' p{margin-bottom:2em!important}';
		}
		if ( state.bigText ) {
			css += 'html{font-size:200%!important}';
		}
		s.textContent = css;
		schedule();
	}

	function clearSim() {
		var s = doc.getElementById( 'nvaa-sim-style' );
		s && s.remove();
		var v = doc.getElementById( 'nvaa-sim-svg' );
		v && v.remove();
	}

	/* ---------------------------------------------------------------- */
	/* Page layer: markers, highlight, tab order, alt labels             */
	/* ---------------------------------------------------------------- */

	function schedule() {
		if ( raf ) {
			return;
		}
		raf = win.requestAnimationFrame( function () {
			raf = 0;
			renderLayer();
		} );
	}

	function onScreen( r ) {
		return r.bottom > 0 && r.right > 0 && r.top < win.innerHeight && r.left < win.innerWidth && ( r.width || r.height );
	}

	function renderLayer() {
		if ( ! layer ) {
			return;
		}
		layer.textContent = '';
		if ( ! state.open ) {
			return;
		}
		var r = state.result;
		if ( state.markers && state.tab === 'issues' ) {
			var placed = 0;
			visibleIssues().forEach( function ( i, idx ) {
				if ( ! i.el || ! i.el.isConnected || placed > 300 || i.el === doc.documentElement || i.el === doc.body ) {
					return;
				}
				var b = i.el.getBoundingClientRect();
				if ( ! onScreen( b ) ) {
					return;
				}
				placed++;
				layer.appendChild(
					h(
						'span',
						{
							class: 'pin ' + i.severity,
							style: 'left:' + Math.max( 10, b.left ) + 'px;top:' + Math.max( 10, b.top ) + 'px',
							title: i.title,
							onclick: function () {
								select( i );
							},
						},
						String( idx + 1 )
					)
				);
			} );
		}

		if ( state.tabMap ) {
			var pts = [];
			state.order.forEach( function ( n, idx ) {
				var b = n.getBoundingClientRect();
				if ( ! b.width && ! b.height ) {
					return;
				}
				pts.push( [ b.left + Math.min( 12, b.width / 2 ), b.top + Math.min( 12, b.height / 2 ), idx, n ] );
			} );
			var path = svg( 'svg', { width: win.innerWidth, height: win.innerHeight, style: 'position:fixed;inset:0' } );
			if ( pts.length > 1 ) {
				path.appendChild(
					svg( 'polyline', {
						points: pts
							.map( function ( p ) {
								return p[ 0 ] + ',' + p[ 1 ];
							} )
							.join( ' ' ),
						fill: 'none',
						stroke: '#3858e9',
						'stroke-width': 2,
						'stroke-dasharray': '5 4',
						opacity: 0.8,
					} )
				);
			}
			layer.appendChild( path );
			pts.forEach( function ( p ) {
				if ( p[ 1 ] < -20 || p[ 1 ] > win.innerHeight + 20 ) {
					return;
				}
				var bad = parseInt( p[ 3 ].getAttribute( 'tabindex' ), 10 ) > 0;
				layer.appendChild( h( 'span', { class: 'tabn' + ( bad ? ' bad' : '' ), style: 'left:' + p[ 0 ] + 'px;top:' + p[ 1 ] + 'px' }, String( p[ 2 ] + 1 ) ) );
			} );
		}

		if ( state.altText ) {
			Array.prototype.forEach.call( doc.querySelectorAll( 'img' ), function ( img ) {
				if ( img.closest( '#wpadminbar' ) ) {
					return;
				}
				var b = img.getBoundingClientRect();
				if ( ! onScreen( b ) || b.width < 16 ) {
					return;
				}
				var has = img.hasAttribute( 'alt' );
				var alt = has ? img.getAttribute( 'alt' ) : '';
				var cls = ! has ? 'alt none' : alt.trim() ? 'alt' : 'alt dec';
				layer.appendChild( h( 'span', { class: cls, style: 'left:' + Math.max( 4, b.left + 4 ) + 'px;top:' + Math.max( 4, b.top + 4 ) + 'px', text: ! has ? __( 'No alt attribute' ) : alt.trim() ? alt : __( 'Decorative (alt="")' ) } ) );
			} );
		}

		if ( state.active && state.active.el && state.active.el.isConnected ) {
			drawBox( state.active.el, state.active.title + ( state.active.detail ? ' · ' + state.active.detail : '' ) );
		} else if ( state.activeEl && state.activeEl.isConnected ) {
			drawBox( state.activeEl, state.activeLabel );
		}

		if ( r && scoreEl ) {
			scoreEl.setAttribute( 'data-score', r.score );
		}
	}

	function drawBox( n, label ) {
		var b = n.getBoundingClientRect();
		var pad = 4;
		layer.appendChild( h( 'div', { class: 'box', style: 'left:' + ( b.left - pad ) + 'px;top:' + ( b.top - pad ) + 'px;width:' + ( b.width + pad * 2 ) + 'px;height:' + ( b.height + pad * 2 ) + 'px' }, h( 'span', { text: label } ) ) );
	}

	function select( i ) {
		state.active = state.active === i ? null : i;
		state.activeEl = null;
		if ( state.active && i.el ) {
			reveal( i.el );
		}
		renderPanel();
	}

	function focusEl( n, label, moveFocus ) {
		if ( ! n ) {
			return;
		}
		state.active = null;
		state.activeEl = n;
		state.activeLabel = label;
		reveal( n );
		if ( moveFocus && typeof n.focus === 'function' ) {
			try {
				n.focus( { preventScroll: true } );
			} catch ( e ) {}
		}
		renderLayer();
	}

	function reveal( n ) {
		// Open collapsed <details> so the element can be seen.
		for ( var p = n.parentElement; p; p = p.parentElement ) {
			if ( p.tagName === 'DETAILS' && ! p.open ) {
				p.open = true;
			}
		}
		var reduce = win.matchMedia && win.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
		try {
			n.scrollIntoView( { behavior: reduce ? 'auto' : 'smooth', block: 'center', inline: 'nearest' } );
		} catch ( e ) {
			n.scrollIntoView();
		}
		win.setTimeout( schedule, 400 );
	}

	function copyReport() {
		var r = state.result;
		var lines = [ __( 'Accessibility check' ) + ': ' + ( doc.title || '' ), win.location.href, sprintf( __( 'Score %d/100' ), r.score ) + ' · ' + r.counts.error + ' ' + SEV.error.toLowerCase() + ', ' + r.counts.warning + ' ' + SEV.warning.toLowerCase() + ', ' + r.counts.notice + ' ' + SEV.notice.toLowerCase(), '' ];
		r.issues.forEach( function ( i ) {
			lines.push( '- [' + SEV_ONE[ i.severity ] + '] ' + i.title + ' (WCAG ' + i.wcag + ')' + ( i.detail ? ' – ' + i.detail : '' ) );
			lines.push( '  ' + i.selector );
		} );
		var txt = lines.join( '\n' );
		var done = function () {
			var b = panel && panel.querySelector( '.ft .btn' );
			if ( b ) {
				b.textContent = __( 'Copied' );
				win.setTimeout( function () {
					b.textContent = __( 'Copy as text' );
				}, 1600 );
			}
		};
		if ( win.navigator.clipboard && win.navigator.clipboard.writeText ) {
			win.navigator.clipboard.writeText( txt ).then( done, function () {} );
		}
	}

	/* ---------------------------------------------------------------- */
	/* Boot                                                              */
	/* ---------------------------------------------------------------- */

	function boot() {
		var link = doc.querySelector( '#wp-admin-bar-nvaa-inspect > a' );
		if ( link ) {
			link.setAttribute( 'role', 'button' );
			link.setAttribute( 'aria-expanded', 'false' );
			link.addEventListener( 'click', function ( e ) {
				e.preventDefault();
				toggle();
			} );
		}
		var wanted = /[?&]nvaa-inspect=1\b/.test( win.location.search ) || saved.open;
		if ( wanted ) {
			// Let late scripts and fonts settle before measuring.
			win.setTimeout( open, 350 );
		}
		win.nvaaInspector = { open: open, close: close, toggle: toggle, run: rerun };
	}

	if ( doc.readyState === 'complete' ) {
		boot();
	} else {
		win.addEventListener( 'load', boot );
	}
} )( window, document, window.nvaaInspectorConfig );
