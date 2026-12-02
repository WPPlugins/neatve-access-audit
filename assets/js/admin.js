/**
 * Neatve Access Audit – admin app.
 *
 * Plain JavaScript on top of the packages WordPress ships (wp.element,
 * wp.components, wp.apiFetch, wp.i18n), so there is no build step and the
 * file you read is the file that runs.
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
	var useMemo = wp.element.useMemo;

	var C = wp.components;
	var Button = C.Button;
	var Spinner = C.Spinner;
	var Notice = C.Notice;
	var SelectControl = C.SelectControl;
	var TextControl = C.TextControl;
	var TextareaControl = C.TextareaControl;
	var ToggleControl = C.ToggleControl;
	var CheckboxControl = C.CheckboxControl;
	var RangeControl = C.RangeControl;
	var Modal = C.Modal;

	var apiFetch = wp.apiFetch;
	var __ = wp.i18n.__;
	var _n = wp.i18n._n;
	var sprintf = wp.i18n.sprintf;
	var D = 'neatve-access-audit';

	config = config || {};

	/* ================================================================ */
	/* Helpers                                                           */
	/* ================================================================ */

	var SEV_LABEL = {
		error: __( 'Error', D ),
		warning: __( 'Warning', D ),
		notice: __( 'Notice', D ),
	};
	var SEV_PLURAL = {
		error: __( 'Errors', D ),
		warning: __( 'Warnings', D ),
		notice: __( 'Notices', D ),
	};
	var SEVERITIES = [ 'error', 'warning', 'notice' ];
	var PRINCIPLES = {
		1: __( 'Perceivable', D ),
		2: __( 'Operable', D ),
		3: __( 'Understandable', D ),
		4: __( 'Robust', D ),
	};
	var PRINCIPLE_HELP = {
		1: __( 'Text alternatives, captions, contrast, structure', D ),
		2: __( 'Keyboard, focus order, link purpose', D ),
		3: __( 'Labels, predictable behaviour', D ),
		4: __( 'Names and roles for assistive technology', D ),
	};
	var CATEGORIES = {
		images: __( 'Images', D ),
		links: __( 'Links', D ),
		structure: __( 'Structure', D ),
		color: __( 'Colour', D ),
		forms: __( 'Forms & controls', D ),
		media: __( 'Media & embeds', D ),
		aria: __( 'ARIA & keyboard', D ),
	};

	function api( path, options ) {
		return apiFetch( Object.assign( { path: '/nvaa/v1' + path }, options || {} ) );
	}

	function errorText( e ) {
		return ( e && e.message ) || __( 'Something went wrong. Please try again.', D );
	}

	function grade( score ) {
		if ( score === null || score === undefined ) {
			return 'none';
		}
		return score >= 90 ? 'good' : score >= 60 ? 'fair' : 'poor';
	}

	function gradeText( score ) {
		var g = grade( score );
		if ( g === 'good' ) {
			return __( 'Good', D );
		}
		if ( g === 'fair' ) {
			return __( 'Needs work', D );
		}
		if ( g === 'poor' ) {
			return __( 'Poor', D );
		}
		return __( 'Not checked', D );
	}

	function fmtNumber( n ) {
		try {
			return new Intl.NumberFormat().format( n );
		} catch ( e ) {
			return String( n );
		}
	}

	function fmtDate( ts, withTime ) {
		if ( ! ts ) {
			return '';
		}
		var s = wp.date && wp.date.getSettings ? wp.date.getSettings().formats : null;
		if ( s && wp.date.dateI18n ) {
			return wp.date.dateI18n( withTime ? s.datetime : s.date, ts * 1000 );
		}
		return new Date( ts * 1000 ).toLocaleString();
	}

	function timeAgo( ts ) {
		if ( ! ts ) {
			return __( 'never', D );
		}
		var diff = Math.round( ts - Date.now() / 1000 );
		var abs = Math.abs( diff );
		var units = [
			[ 60, 'second', 1 ],
			[ 3600, 'minute', 60 ],
			[ 86400, 'hour', 3600 ],
			[ 2592000, 'day', 86400 ],
			[ 31536000, 'month', 2592000 ],
			[ Infinity, 'year', 31536000 ],
		];
		try {
			var rtf = new Intl.RelativeTimeFormat( document.documentElement.lang || undefined, { numeric: 'auto' } );
			for ( var i = 0; i < units.length; i++ ) {
				if ( abs < units[ i ][ 0 ] ) {
					return rtf.format( Math.round( diff / units[ i ][ 2 ] ), units[ i ][ 1 ] );
				}
			}
		} catch ( e ) {}
		return fmtDate( ts, true );
	}

	function download( file ) {
		var blob = new Blob( [ file.content ], { type: file.mime + ';charset=utf-8' } );
		var url = URL.createObjectURL( blob );
		var a = document.createElement( 'a' );
		a.href = url;
		a.download = file.filename;
		document.body.appendChild( a );
		a.click();
		a.remove();
		setTimeout( function () {
			URL.revokeObjectURL( url );
		}, 1000 );
	}

	function useDebounced( value, delay ) {
		var state = useState( value );
		useEffect(
			function () {
				var t = setTimeout( function () {
					state[ 1 ]( value );
				}, delay );
				return function () {
					clearTimeout( t );
				};
			},
			[ value, delay ]
		);
		return state[ 0 ];
	}

	/* ---------------- Router (hash based: #/tab/arg) ---------------- */

	function parseHash() {
		var h = window.location.hash.replace( /^#\/?/, '' );
		// Links from v1 used #post-123.
		var legacy = h.match( /^post-(\d+)$/ );
		if ( legacy ) {
			return { tab: 'issues', arg: legacy[ 1 ] };
		}
		var parts = h.split( '/' );
		return { tab: parts[ 0 ] || 'overview', arg: parts[ 1 ] || '' };
	}

	function useRoute() {
		var state = useState( parseHash() );
		useEffect( function () {
			function on() {
				state[ 1 ]( parseHash() );
			}
			window.addEventListener( 'hashchange', on );
			return function () {
				window.removeEventListener( 'hashchange', on );
			};
		}, [] );
		var go = useCallback( function ( tab, arg ) {
			window.location.hash = '/' + tab + ( arg ? '/' + arg : '' );
		}, [] );
		return [ state[ 0 ], go ];
	}

	/* ---------------- Toasts ---------------- */

	var toastListeners = [];
	function toast( text, status ) {
		toastListeners.forEach( function ( fn ) {
			fn( { id: Date.now() + Math.random(), text: text, status: status || 'success' } );
		} );
	}

	function Toasts() {
		var state = useState( [] );
		var list = state[ 0 ];
		var setList = state[ 1 ];
		useEffect( function () {
			function add( t ) {
				setList( function ( l ) {
					return l.concat( [ t ] ).slice( -3 );
				} );
				setTimeout( function () {
					setList( function ( l ) {
						return l.filter( function ( x ) {
							return x.id !== t.id;
						} );
					} );
				}, 5000 );
			}
			toastListeners.push( add );
			return function () {
				toastListeners = toastListeners.filter( function ( f ) {
					return f !== add;
				} );
			};
		}, [] );
		return el(
			'div',
			{ className: 'nvaa-toasts', role: 'status', 'aria-live': 'polite' },
			list.map( function ( t ) {
				return el( 'div', { key: t.id, className: 'nvaa-toast is-' + t.status }, t.text );
			} )
		);
	}

	/* ---------------- Contrast maths (mirrors NVAA_Contrast) ---------------- */

	var Contrast = {
		parse: function ( v ) {
			v = String( v || '' ).trim().toLowerCase();
			var m = v.match( /^#?([0-9a-f]{3}|[0-9a-f]{6})$/ );
			if ( m ) {
				var h = m[ 1 ];
				if ( h.length === 3 ) {
					h = h[ 0 ] + h[ 0 ] + h[ 1 ] + h[ 1 ] + h[ 2 ] + h[ 2 ];
				}
				return [ parseInt( h.substr( 0, 2 ), 16 ), parseInt( h.substr( 2, 2 ), 16 ), parseInt( h.substr( 4, 2 ), 16 ) ];
			}
			m = v.match( /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/ );
			if ( m ) {
				return [ +m[ 1 ], +m[ 2 ], +m[ 3 ] ];
			}
			return null;
		},
		lum: function ( rgb ) {
			var c = rgb.map( function ( x ) {
				x = x / 255;
				return x <= 0.04045 ? x / 12.92 : Math.pow( ( x + 0.055 ) / 1.055, 2.4 );
			} );
			return 0.2126 * c[ 0 ] + 0.7152 * c[ 1 ] + 0.0722 * c[ 2 ];
		},
		ratio: function ( a, b ) {
			var l1 = Contrast.lum( a );
			var l2 = Contrast.lum( b );
			return ( Math.max( l1, l2 ) + 0.05 ) / ( Math.min( l1, l2 ) + 0.05 );
		},
		hex: function ( rgb ) {
			return (
				'#' +
				rgb
					.map( function ( x ) {
						return ( '0' + Math.round( Math.max( 0, Math.min( 255, x ) ) ).toString( 16 ) ).slice( -2 );
					} )
					.join( '' )
			);
		},
		toHsl: function ( rgb ) {
			var r = rgb[ 0 ] / 255,
				g = rgb[ 1 ] / 255,
				b = rgb[ 2 ] / 255;
			var max = Math.max( r, g, b ),
				min = Math.min( r, g, b );
			var l = ( max + min ) / 2,
				h = 0,
				s = 0;
			if ( max !== min ) {
				var d = max - min;
				s = l > 0.5 ? d / ( 2 - max - min ) : d / ( max + min );
				if ( max === r ) {
					h = ( g - b ) / d + ( g < b ? 6 : 0 );
				} else if ( max === g ) {
					h = ( b - r ) / d + 2;
				} else {
					h = ( r - g ) / d + 4;
				}
				h /= 6;
			}
			return [ h, s, l ];
		},
		fromHsl: function ( h, s, l ) {
			function f( p, q, t ) {
				if ( t < 0 ) t += 1;
				if ( t > 1 ) t -= 1;
				if ( t < 1 / 6 ) return p + ( q - p ) * 6 * t;
				if ( t < 1 / 2 ) return q;
				if ( t < 2 / 3 ) return p + ( q - p ) * ( 2 / 3 - t ) * 6;
				return p;
			}
			if ( s === 0 ) {
				return [ l * 255, l * 255, l * 255 ];
			}
			var q = l < 0.5 ? l * ( 1 + s ) : l + s - l * s;
			var p = 2 * l - q;
			return [ f( p, q, h + 1 / 3 ) * 255, f( p, q, h ) * 255, f( p, q, h - 1 / 3 ) * 255 ];
		},
		/** Nearest colour (same hue) to `move` that reaches `need` against `fixed`. */
		suggest: function ( move, fixed, need ) {
			var hsl = Contrast.toHsl( move );
			var best = null;
			var bestDelta = 2;
			[ -1, 1 ].forEach( function ( dir ) {
				for ( var step = 1; step <= 100; step++ ) {
					var nl = hsl[ 2 ] + ( dir * step ) / 100;
					if ( nl < 0 || nl > 1 ) {
						break;
					}
					var rgb = Contrast.fromHsl( hsl[ 0 ], hsl[ 1 ], nl );
					if ( Contrast.ratio( rgb, fixed ) >= need ) {
						if ( step < bestDelta * 100 ) {
							bestDelta = step / 100;
							best = Contrast.hex( rgb );
						}
						break;
					}
				}
			} );
			return best;
		},
	};

	/* ================================================================ */
	/* Small UI pieces                                                   */
	/* ================================================================ */

	function ScoreRing( props ) {
		var score = props.score;
		var size = props.size || 148;
		var r = 54;
		var circ = 2 * Math.PI * r;
		var shown = useAnimatedNumber( score === null || score === undefined ? 0 : score );
		var label =
			score === null || score === undefined
				? __( 'No score yet', D )
				: sprintf( __( 'Accessibility score: %d out of 100', D ), score );
		return el(
			'div',
			{ className: 'nvaa-ring is-' + grade( score ), role: 'img', 'aria-label': label, style: { width: size, height: size } },
			el(
				'svg',
				{ viewBox: '0 0 120 120', width: size, height: size, 'aria-hidden': 'true', focusable: 'false' },
				el( 'circle', { cx: 60, cy: 60, r: r, className: 'nvaa-ring__track' } ),
				el( 'circle', {
					cx: 60,
					cy: 60,
					r: r,
					className: 'nvaa-ring__value',
					strokeDasharray: circ,
					strokeDashoffset: circ - ( circ * shown ) / 100,
					transform: 'rotate(-90 60 60)',
				} )
			),
			el(
				'span',
				{ className: 'nvaa-ring__inner', 'aria-hidden': 'true' },
				el( 'span', { className: 'nvaa-ring__num' }, score === null || score === undefined ? '–' : Math.round( shown ) ),
				el( 'span', { className: 'nvaa-ring__of' }, props.caption || gradeText( score ) )
			)
		);
	}

	function useAnimatedNumber( target ) {
		var state = useState( 0 );
		var frame = useRef( 0 );
		var from = useRef( 0 );
		useEffect(
			function () {
				var reduce = window.matchMedia && window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
				if ( reduce ) {
					state[ 1 ]( target );
					from.current = target;
					return;
				}
				var start = null;
				var begin = from.current;
				function step( t ) {
					if ( start === null ) {
						start = t;
					}
					var p = Math.min( 1, ( t - start ) / 700 );
					var eased = 1 - Math.pow( 1 - p, 3 );
					var v = begin + ( target - begin ) * eased;
					state[ 1 ]( v );
					from.current = v;
					if ( p < 1 ) {
						frame.current = requestAnimationFrame( step );
					}
				}
				frame.current = requestAnimationFrame( step );
				return function () {
					cancelAnimationFrame( frame.current );
				};
			},
			[ target ]
		);
		return state[ 0 ];
	}

	function Sev( props ) {
		return el( 'span', { className: 'nvaa-sev is-' + props.severity }, SEV_LABEL[ props.severity ] );
	}

	function Badge( props ) {
		var s = props.score;
		return el(
			'span',
			{ className: 'nvaa-badge is-' + grade( s ), title: s === null ? __( 'Not checked yet', D ) : sprintf( __( 'Score %d of 100', D ), s ) },
			s === null || s === undefined ? '–' : s
		);
	}

	function Chips( props ) {
		var c = props.counts;
		if ( ! c ) {
			return el( 'span', { className: 'nvaa-muted' }, '—' );
		}
		return el(
			'span',
			{ className: 'nvaa-chips' },
			SEVERITIES.map( function ( s ) {
				return el(
					'span',
					{
						key: s,
						className: 'nvaa-chip is-' + s + ( c[ s ] ? '' : ' is-zero' ),
						title: c[ s ] + ' ' + SEV_PLURAL[ s ].toLowerCase(),
					},
					el( 'span', { className: 'screen-reader-text' }, SEV_PLURAL[ s ] + ': ' ),
					c[ s ]
				);
			} )
		);
	}

	function Card( props ) {
		return el(
			'section',
			{ className: 'nvaa-card ' + ( props.className || '' ), 'aria-labelledby': props.title ? props.id : undefined },
			props.title || props.actions
				? el(
						'header',
						{ className: 'nvaa-card__head' },
						props.title ? el( 'h2', { id: props.id }, props.title ) : null,
						props.subtitle ? el( 'p', { className: 'nvaa-card__sub' }, props.subtitle ) : null,
						props.actions ? el( 'div', { className: 'nvaa-card__actions' }, props.actions ) : null
				  )
				: null,
			props.children
		);
	}

	function Pager( props ) {
		if ( props.pages <= 1 ) {
			return null;
		}
		return el(
			'nav',
			{ className: 'nvaa-pager', 'aria-label': __( 'Pagination', D ) },
			el( Button, { variant: 'secondary', size: 'compact', disabled: props.page <= 1, onClick: function () { props.onChange( props.page - 1 ); } }, __( 'Previous', D ) ),
			el( 'span', null, sprintf( __( 'Page %1$d of %2$d', D ), props.page, props.pages ) ),
			el( Button, { variant: 'secondary', size: 'compact', disabled: props.page >= props.pages, onClick: function () { props.onChange( props.page + 1 ); } }, __( 'Next', D ) )
		);
	}

	function Empty( props ) {
		return el(
			'div',
			{ className: 'nvaa-empty' },
			props.icon ? el( 'span', { className: 'nvaa-empty__icon dashicons dashicons-' + props.icon, 'aria-hidden': 'true' } ) : null,
			el( 'p', { className: 'nvaa-empty__title' }, props.title ),
			props.text ? el( 'p', { className: 'nvaa-muted' }, props.text ) : null,
			props.children
		);
	}

	function Segmented( props ) {
		return el(
			'div',
			{ className: 'nvaa-seg', role: 'radiogroup', 'aria-label': props.label },
			props.options.map( function ( o ) {
				var on = o.value === props.value;
				return el(
					'button',
					{
						key: o.value,
						type: 'button',
						role: 'radio',
						'aria-checked': on,
						className: 'nvaa-seg__btn' + ( on ? ' is-on' : '' ),
						onClick: function () {
							props.onChange( o.value );
						},
					},
					o.label,
					o.count !== undefined ? el( 'span', { className: 'nvaa-seg__count' }, o.count ) : null
				);
			} )
		);
	}

	function Delta( props ) {
		var d = props.value;
		if ( ! d ) {
			return null;
		}
		// For problem counts "down" is good; for scores "up" is good.
		var good = props.invert ? d < 0 : d > 0;
		return el(
			'span',
			{ className: 'nvaa-delta ' + ( good ? 'is-good' : 'is-bad' ) },
			el( 'span', { 'aria-hidden': 'true' }, d > 0 ? '▲ ' : '▼ ' ),
			el( 'span', { className: 'screen-reader-text' }, d > 0 ? __( 'up', D ) + ' ' : __( 'down', D ) + ' ' ),
			Math.abs( d )
		);
	}

	/* ================================================================ */
	/* Charts                                                            */
	/* ================================================================ */

	function TrendChart( props ) {
		var data = ( props.history || [] ).filter( function ( p ) {
			return p.score !== null;
		} );
		var hover = useState( null );
		var W = 640;
		var H = 200;
		var pad = { l: 34, r: 12, t: 12, b: 26 };

		if ( data.length < 2 ) {
			return el( Empty, {
				icon: 'chart-line',
				title: __( 'Your trend appears after the second scan', D ),
				text: __( 'Each full scan (manual or scheduled) adds one point per day.', D ),
			} );
		}

		var maxIssues = Math.max.apply(
			null,
			data.map( function ( p ) {
				return p.error + p.warning;
			} ).concat( [ 1 ] )
		);
		var x = function ( i ) {
			return pad.l + ( i * ( W - pad.l - pad.r ) ) / ( data.length - 1 );
		};
		var y = function ( v ) {
			return pad.t + ( 1 - v / 100 ) * ( H - pad.t - pad.b );
		};
		var yi = function ( v ) {
			return pad.t + ( 1 - v / maxIssues ) * ( H - pad.t - pad.b );
		};
		var line = data
			.map( function ( p, i ) {
				return ( i ? 'L' : 'M' ) + x( i ).toFixed( 1 ) + ' ' + y( p.score ).toFixed( 1 );
			} )
			.join( ' ' );
		var area = line + ' L' + x( data.length - 1 ).toFixed( 1 ) + ' ' + y( 0 ) + ' L' + x( 0 ).toFixed( 1 ) + ' ' + y( 0 ) + ' Z';
		var errLine = data
			.map( function ( p, i ) {
				return ( i ? 'L' : 'M' ) + x( i ).toFixed( 1 ) + ' ' + yi( p.error + p.warning ).toFixed( 1 );
			} )
			.join( ' ' );

		var h = hover[ 0 ];
		var tickEvery = Math.max( 1, Math.ceil( data.length / 6 ) );

		return el(
			'div',
			{ className: 'nvaa-trend' },
			el(
				'div',
				{ className: 'nvaa-legend', 'aria-hidden': 'true' },
				el( 'span', { className: 'nvaa-legend__item is-score' }, __( 'Score', D ) ),
				el( 'span', { className: 'nvaa-legend__item is-issues' }, __( 'Errors + warnings', D ) )
			),
			el(
				'svg',
				{
					viewBox: '0 0 ' + W + ' ' + H,
					className: 'nvaa-trend__svg',
					role: 'img',
					'aria-label': sprintf(
						__( 'Score trend over %1$d scans, from %2$d to %3$d.', D ),
						data.length,
						data[ 0 ].score,
						data[ data.length - 1 ].score
					),
					onMouseLeave: function () {
						hover[ 1 ]( null );
					},
				},
				[ 0, 50, 90, 100 ].map( function ( v ) {
					return el(
						'g',
						{ key: v },
						el( 'line', { x1: pad.l, x2: W - pad.r, y1: y( v ), y2: y( v ), className: 'nvaa-trend__grid' + ( v === 90 ? ' is-target' : '' ) } ),
						el( 'text', { x: pad.l - 6, y: y( v ) + 4, className: 'nvaa-trend__axis', textAnchor: 'end' }, v )
					);
				} ),
				el( 'path', { d: area, className: 'nvaa-trend__area' } ),
				el( 'path', { d: errLine, className: 'nvaa-trend__issues' } ),
				el( 'path', { d: line, className: 'nvaa-trend__line' } ),
				data.map( function ( p, i ) {
					return el(
						'g',
						{ key: i },
						i % tickEvery === 0 || i === data.length - 1
							? el( 'text', { x: x( i ), y: H - 6, className: 'nvaa-trend__axis', textAnchor: 'middle' }, fmtShortDate( p.t ) )
							: null,
						el( 'circle', { cx: x( i ), cy: y( p.score ), r: h === i ? 5 : 3, className: 'nvaa-trend__dot' } ),
						el( 'rect', {
							x: x( i ) - ( W - pad.l - pad.r ) / ( data.length - 1 ) / 2,
							y: 0,
							width: ( W - pad.l - pad.r ) / ( data.length - 1 ),
							height: H,
							fill: 'transparent',
							onMouseEnter: function () {
								hover[ 1 ]( i );
							},
						} )
					);
				} )
			),
			h !== null
				? el(
						'div',
						{
							className: 'nvaa-trend__tip',
							style: { left: ( x( h ) / W ) * 100 + '%' },
							'aria-hidden': 'true',
						},
						el( 'strong', null, fmtDate( data[ h ].t ) ),
						el( 'span', null, sprintf( __( 'Score %d', D ), data[ h ].score ) ),
						el( 'span', null, sprintf( __( '%1$d errors, %2$d warnings', D ), data[ h ].error, data[ h ].warning ) )
				  )
				: null,
			// Same data as a table for screen readers.
			el(
				'table',
				{ className: 'screen-reader-text' },
				el( 'caption', null, __( 'Score history', D ) ),
				el( 'thead', null, el( 'tr', null, el( 'th', null, __( 'Date', D ) ), el( 'th', null, __( 'Score', D ) ), el( 'th', null, SEV_PLURAL.error ), el( 'th', null, SEV_PLURAL.warning ) ) ),
				el(
					'tbody',
					null,
					data.map( function ( p, i ) {
						return el( 'tr', { key: i }, el( 'td', null, fmtDate( p.t ) ), el( 'td', null, p.score ), el( 'td', null, p.error ), el( 'td', null, p.warning ) );
					} )
				)
			)
		);
	}

	function fmtShortDate( ts ) {
		try {
			return new Date( ts * 1000 ).toLocaleDateString( document.documentElement.lang || undefined, { month: 'short', day: 'numeric' } );
		} catch ( e ) {
			return fmtDate( ts );
		}
	}

	function StackBar( props ) {
		var total = props.items.reduce( function ( s, i ) {
			return s + i.value;
		}, 0 );
		return el(
			'div',
			{ className: 'nvaa-stack' },
			el(
				'div',
				{ className: 'nvaa-stack__bar', 'aria-hidden': 'true' },
				total
					? props.items.map( function ( i ) {
							return i.value
								? el( 'span', { key: i.key, className: 'nvaa-stack__seg is-' + i.key, style: { width: ( i.value / total ) * 100 + '%' } } )
								: null;
					  } )
					: el( 'span', { className: 'nvaa-stack__seg is-empty', style: { width: '100%' } } )
			),
			el(
				'ul',
				{ className: 'nvaa-stack__legend' },
				props.items.map( function ( i ) {
					return el(
						'li',
						{ key: i.key },
						el( 'span', { className: 'nvaa-dot is-' + i.key, 'aria-hidden': 'true' } ),
						i.label,
						el( 'strong', null, fmtNumber( i.value ) ),
						total ? el( 'span', { className: 'nvaa-muted' }, Math.round( ( i.value / total ) * 100 ) + '%' ) : null
					);
				} )
			)
		);
	}

	function Donut( props ) {
		var total = props.items.reduce( function ( s, i ) {
			return s + i.value;
		}, 0 );
		var r = 40;
		var circ = 2 * Math.PI * r;
		var offset = 0;
		return el(
			'div',
			{ className: 'nvaa-donut' },
			el(
				'svg',
				{ viewBox: '0 0 100 100', width: 132, height: 132, 'aria-hidden': 'true', focusable: 'false' },
				el( 'circle', { cx: 50, cy: 50, r: r, className: 'nvaa-donut__track' } ),
				total
					? props.items.map( function ( i, idx ) {
							var len = ( i.value / total ) * circ;
							var seg = el( 'circle', {
								key: i.key,
								cx: 50,
								cy: 50,
								r: r,
								className: 'nvaa-donut__seg is-c' + idx,
								strokeDasharray: len + ' ' + ( circ - len ),
								strokeDashoffset: -offset,
								transform: 'rotate(-90 50 50)',
							} );
							offset += len;
							return seg;
					  } )
					: null,
				el( 'text', { x: 50, y: 48, textAnchor: 'middle', className: 'nvaa-donut__num' }, fmtNumber( total ) ),
				el( 'text', { x: 50, y: 62, textAnchor: 'middle', className: 'nvaa-donut__label' }, __( 'issues', D ) )
			),
			el(
				'ul',
				{ className: 'nvaa-donut__legend' },
				props.items.map( function ( i, idx ) {
					return el(
						'li',
						{ key: i.key },
						el( 'span', { className: 'nvaa-dot is-c' + idx, 'aria-hidden': 'true' } ),
						props.onPick
							? el( 'button', { type: 'button', className: 'nvaa-linkish', onClick: function () { props.onPick( i.key ); } }, i.label )
							: i.label,
						el( 'strong', null, fmtNumber( i.value ) )
					);
				} )
			)
		);
	}

	/* ================================================================ */
	/* Scanner                                                           */
	/* ================================================================ */

	function useScan( onDone ) {
		var state = useState( { running: false, done: 0, total: 0, error: '', started: 0 } );
		var stop = useRef( false );
		var run = useCallback(
			function () {
				stop.current = false;
				state[ 1 ]( { running: true, done: 0, total: 0, error: '', started: Date.now() } );
				var offset = 0;
				function next() {
					return api( '/scan/batch', { method: 'POST', data: { offset: offset } } ).then( function ( r ) {
						offset = r.offset;
						state[ 1 ]( function ( s ) {
							return Object.assign( {}, s, { done: r.offset, total: r.total } );
						} );
						if ( r.done || stop.current ) {
							state[ 1 ]( function ( s ) {
								return Object.assign( {}, s, { running: false } );
							} );
							toast( r.done ? __( 'Scan complete.', D ) : __( 'Scan stopped.', D ) );
							if ( onDone ) {
								onDone();
							}
							return null;
						}
						return next();
					} );
				}
				next().catch( function ( e ) {
					state[ 1 ]( function ( s ) {
						return Object.assign( {}, s, { running: false, error: errorText( e ) } );
					} );
				} );
			},
			[ onDone ]
		);
		return [
			state[ 0 ],
			run,
			function () {
				stop.current = true;
			},
		];
	}

	function ScanControl( props ) {
		var scan = props.scan;
		var pct = scan.total ? Math.round( ( scan.done / scan.total ) * 100 ) : 0;
		var eta = '';
		if ( scan.running && scan.done > 0 && scan.total > scan.done ) {
			var per = ( Date.now() - scan.started ) / scan.done;
			var left = Math.round( ( per * ( scan.total - scan.done ) ) / 1000 );
			eta = left > 60 ? sprintf( __( 'about %d min left', D ), Math.ceil( left / 60 ) ) : sprintf( __( 'about %d s left', D ), Math.max( 1, left ) );
		}
		return el(
			'div',
			{ className: 'nvaa-scan' },
			scan.running
				? el(
						Fragment,
						null,
						el(
							'div',
							{ className: 'nvaa-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': __( 'Scan progress', D ) },
							el( 'div', { className: 'nvaa-progress__bar', style: { width: pct + '%' } } )
						),
						el(
							'p',
							{ 'aria-live': 'polite', className: 'nvaa-scan__status' },
							scan.total ? sprintf( __( 'Checked %1$d of %2$d', D ), scan.done, scan.total ) : __( 'Starting…', D ),
							eta ? el( 'span', { className: 'nvaa-muted' }, ' · ' + eta ) : null
						),
						el( Button, { variant: 'tertiary', onClick: props.onStop }, __( 'Stop', D ) )
				  )
				: el(
						Button,
						{ variant: 'primary', onClick: props.onStart, icon: 'update', className: 'nvaa-scan__btn' },
						props.hasData ? __( 'Scan all content again', D ) : __( 'Scan my site', D )
				  ),
			scan.error ? el( Notice, { status: 'error', isDismissible: false }, scan.error ) : null
		);
	}

	/* ================================================================ */
	/* Overview                                                          */
	/* ================================================================ */

	/* ---------------- Get set up ---------------- */

	var SETUP_KEY = 'nvaa-setup-hidden';

	function SetupGuide( props ) {
		var hidden = useState( function () {
			try {
				return window.localStorage.getItem( SETUP_KEY ) === '1';
			} catch ( e ) {
				return false;
			}
		} );
		var s = props.summary;
		var go = props.go;
		var seo = config.seo || {};
		var steps = [
			{ key: 'scan', done: s.scanned > 0, title: __( 'Scan your content', D ), text: __( 'Checks every post and page in small batches.', D ), action: __( 'Start scan', D ), run: props.startScan },
			{ key: 'theme', done: !! readTpl(), title: __( 'Check your theme', D ), text: __( 'Finds problems in the header, menu and footer that repeat on every page.', D ), action: __( 'Scan templates', D ), run: function () { go( 'templates' ); } },
			{ key: 'seo', done: !! readSeo(), title: __( 'See how you look in Google', D ), text: __( 'Previews of search results and social cards for each kind of page.', D ), action: __( 'Check search', D ), run: function () { go( 'seo', 'site' ); } },
			{ key: 'fixes', done: ( config.fixesOn || [] ).length > 0, title: __( 'Switch on quick fixes', D ), text: __( 'Skip link, focus ring, zoom and more, without touching the theme.', D ), action: __( 'Choose fixes', D ), run: function () { go( 'settings', 'frontend' ); }, hide: ! config.canManage },
			{ key: 'output', done: !! seo.active || !! seo.conflict, title: __( 'Turn on search & social output', D ), text: __( 'Descriptions, share cards and structured data in one switch.', D ), action: __( 'Open', D ), run: function () { go( 'seo', 'settings' ); }, hide: ! config.canManage },
			{ key: 'inspect', done: false, optional: true, title: __( 'Try the live inspector', D ), text: __( 'Open any page while logged in and press Alt+Shift+A.', D ), action: __( 'Inspect home page', D ), run: function () { window.open( inspectUrl( config.homeUrl ), '_blank', 'noopener' ); }, hide: ! config.inspector },
		].filter( function ( x ) {
			return ! x.hide;
		} );
		var required = steps.filter( function ( x ) {
			return ! x.optional;
		} );
		var done = required.filter( function ( x ) {
			return x.done;
		} ).length;
		if ( hidden[ 0 ] || done === required.length ) {
			return null;
		}
		function hide() {
			hidden[ 1 ]( true );
			try {
				window.localStorage.setItem( SETUP_KEY, '1' );
			} catch ( e ) {}
		}
		var next = steps.filter( function ( x ) {
			return ! x.done;
		} )[ 0 ];
		return el(
			Card,
			{
				id: 'nvaa-setup-h',
				className: 'nvaa-setup',
				title: __( 'Get set up', D ),
				subtitle: sprintf( __( '%1$d of %2$d done. About five minutes in total.', D ), done, required.length ),
				actions: el( Button, { variant: 'tertiary', size: 'compact', onClick: hide }, __( 'Hide', D ) ),
			},
			el( 'div', { className: 'nvaa-setup__bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': required.length, 'aria-valuenow': done, 'aria-label': __( 'Setup progress', D ) }, el( 'i', { style: { width: Math.round( ( 100 * done ) / required.length ) + '%' } } ) ),
			el(
				'ol',
				{ className: 'nvaa-setup__steps' },
				steps.map( function ( x ) {
					return el(
						'li',
						{ key: x.key, className: ( x.done ? 'is-done' : '' ) + ( x === next ? ' is-next' : '' ) },
						el( 'span', { className: 'nvaa-setup__check', 'aria-hidden': 'true' }, x.done ? '✓' : '' ),
						el( 'div', null, el( 'strong', null, x.title, x.done ? el( 'span', { className: 'screen-reader-text' }, ' ' + __( '(done)', D ) ) : null ), el( 'p', { className: 'nvaa-muted' }, x.text ) ),
						x.done ? null : el( Button, { variant: x === next ? 'primary' : 'secondary', size: 'compact', onClick: x.run }, x.action )
					);
				} )
			)
		);
	}

	function Overview( props ) {
		var s = props.summary;
		var go = props.go;
		var rules = s.rules || {};
		var scanned = s.scanned > 0;
		var history = s.history || [];
		var prev = history.length > 1 ? history[ history.length - 2 ] : null;
		var last = history.length ? history[ history.length - 1 ] : null;

		var topRules = Object.keys( s.by_rule || {} ).slice( 0, 6 );
		var maxRule = topRules.length ? s.by_rule[ topRules[ 0 ] ] : 1;

		var heroText;
		if ( ! scanned ) {
			heroText = __( 'Check every post and page for common WCAG 2.2 problems. Scans run in small batches, so they are safe on any host.', D );
		} else if ( s.score >= 90 ) {
			heroText = __( 'Great work. Keep an eye on new content and fix the remaining items below.', D );
		} else if ( s.score >= 60 ) {
			heroText = __( 'You are on your way. Fixing the errors first gives you the biggest jump in score.', D );
		} else {
			heroText = __( 'Many pages have problems that block people. Start with the most common ones below — one fix often repairs many pages.', D );
		}

		return el(
			'div',
			{ className: 'nvaa-overview' },
			el(
				'section',
				{ className: 'nvaa-hero nvaa-card is-' + grade( s.score ) },
				el( ScoreRing, { score: scanned ? s.score : null } ),
				el(
					'div',
					{ className: 'nvaa-hero__text' },
					el( 'p', { className: 'nvaa-eyebrow' }, __( 'Site accessibility score', D ) ),
					el(
						'h2',
						{ className: 'nvaa-hero__title' },
						scanned ? sprintf( __( '%1$d of %2$d pages checked', D ), s.scanned, s.total ) : __( 'Let’s check your site', D ),
						prev && last && last.score !== null && prev.score !== null ? el( Delta, { value: last.score - prev.score } ) : null
					),
					el( 'p', null, heroText ),
					el( ScanControl, { scan: props.scan, onStart: props.startScan, onStop: props.stopScan, hasData: scanned } ),
					el(
						'p',
						{ className: 'nvaa-hero__meta nvaa-muted' },
						s.last_scan ? sprintf( __( 'Last full scan %s.', D ), timeAgo( s.last_scan ) ) + ' ' : '',
						s.background ? __( 'A scheduled scan is running in the background.', D ) + ' ' : '',
						s.nextRun ? sprintf( __( 'Next scheduled scan %s.', D ), timeAgo( s.nextRun ) ) : config.canManage && s.schedule === 'off'
							? el( 'button', { type: 'button', className: 'nvaa-linkish', onClick: function () { go( 'settings', 'automation' ); } }, __( 'Schedule automatic scans', D ) )
							: null
					)
				)
			),
			el( SetupGuide, { summary: s, go: go, startScan: props.startScan } ),
			scanned
				? el(
						Fragment,
						null,
						el(
							'div',
							{ className: 'nvaa-stats' },
							SEVERITIES.map( function ( sev ) {
								return el(
									'button',
									{
										key: sev,
										type: 'button',
										className: 'nvaa-stat is-' + sev,
										onClick: function () {
											props.setFilters( { severity: sev, rule: '' } );
											go( 'issues' );
										},
									},
									el( 'span', { className: 'nvaa-stat__label' }, SEV_PLURAL[ sev ] ),
									el(
										'span',
										{ className: 'nvaa-stat__num' },
										fmtNumber( s.counts[ sev ] ),
										prev ? el( Delta, { value: s.counts[ sev ] - prev[ sev ], invert: true } ) : null
									),
									el( 'span', { className: 'nvaa-stat__hint' }, __( 'View pages →', D ) )
								);
							} ),
							el(
								'div',
								{ className: 'nvaa-stat is-clean' },
								el( 'span', { className: 'nvaa-stat__label' }, __( 'Pages without problems', D ) ),
								el( 'span', { className: 'nvaa-stat__num' }, fmtNumber( s.clean ) ),
								el( 'span', { className: 'nvaa-stat__hint' }, s.scanned ? Math.round( ( s.clean / s.scanned ) * 100 ) + '%' : '' )
							)
						),
						el(
							'div',
							{ className: 'nvaa-grid' },
							el(
								Card,
								{ id: 'nvaa-trend', title: __( 'Trend', D ), subtitle: __( 'Site score after each full scan', D ), className: 'is-wide' },
								el( TrendChart, { history: history } )
							),
							el(
								Card,
								{ id: 'nvaa-dist', title: __( 'Pages by score', D ) },
								el( StackBar, {
									items: [
										{ key: 'good', label: __( '90–100', D ), value: s.buckets.good },
										{ key: 'fair', label: __( '60–89', D ), value: s.buckets.fair },
										{ key: 'poor', label: __( 'Below 60', D ), value: s.buckets.poor },
									],
								} ),
								s.worst && s.worst.length
									? el(
											Fragment,
											null,
											el( 'h3', { className: 'nvaa-subhead' }, __( 'Needs attention', D ) ),
											el(
												'ol',
												{ className: 'nvaa-worst' },
												s.worst.map( function ( w ) {
													return el(
														'li',
														{ key: w.id },
														el( Badge, { score: w.score } ),
														el( 'a', { href: '#/issues/' + w.id }, w.title )
													);
												} )
											)
									  )
									: null
							),
							el(
								Card,
								{ id: 'nvaa-top', title: __( 'Most common problems', D ), subtitle: __( 'Fix these first: one fix pattern often repairs many pages.', D ), className: 'is-wide' },
								topRules.length
									? el(
											'ul',
											{ className: 'nvaa-bars' },
											topRules.map( function ( id ) {
												var r = rules[ id ] || { title: id, severity: 'notice', wcag: '' };
												var n = s.by_rule[ id ];
												return el(
													'li',
													{ key: id },
													el(
														'div',
														{ className: 'nvaa-bars__row' },
														el( Sev, { severity: r.severity } ),
														el( 'span', { className: 'nvaa-bars__title' }, r.title ),
														el( 'span', { className: 'nvaa-bars__n' }, fmtNumber( n ) )
													),
													el( 'div', { className: 'nvaa-bars__track', 'aria-hidden': 'true' }, el( 'div', { className: 'nvaa-bars__fill is-' + r.severity, style: { width: Math.max( 3, ( n / maxRule ) * 100 ) + '%' } } ) ),
													el(
														'div',
														{ className: 'nvaa-bars__actions' },
														el(
															'button',
															{
																type: 'button',
																className: 'nvaa-linkish',
																onClick: function () {
																	props.setFilters( { rule: id, severity: '' } );
																	go( 'issues' );
																},
															},
															__( 'Show pages', D )
														),
														id.indexOf( 'img-alt' ) === 0 && config.canUpload
															? el( 'button', { type: 'button', className: 'nvaa-linkish', onClick: function () { go( 'images' ); } }, __( 'Fix in the media library', D ) )
															: null,
														id.indexOf( 'contrast' ) === 0
															? el( 'button', { type: 'button', className: 'nvaa-linkish', onClick: function () { go( 'contrast' ); } }, __( 'Open contrast checker', D ) )
															: null,
														el( 'a', { href: r.url, target: '_blank', rel: 'noopener noreferrer', className: 'nvaa-wcag' }, 'WCAG ' + r.wcag, el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) )
													)
												);
											} )
									  )
									: el( Empty, { icon: 'yes-alt', title: __( 'No problems found. Nice work.', D ) } )
							),
							el(
								Card,
								{ id: 'nvaa-cat', title: __( 'By category', D ) },
								el( Donut, {
									items: Object.keys( CATEGORIES )
										.map( function ( k ) {
											return { key: k, label: CATEGORIES[ k ], value: ( s.by_category || {} )[ k ] || 0 };
										} )
										.filter( function ( i ) {
											return i.value > 0;
										} ),
								} )
							),
							el(
								Card,
								{ id: 'nvaa-pri', title: __( 'WCAG principles', D ), subtitle: __( 'Where your issues fall in the POUR model', D ) },
								el(
									'ul',
									{ className: 'nvaa-pour' },
									Object.keys( PRINCIPLES ).map( function ( k ) {
										var n = ( s.by_principle || {} )[ k ] || 0;
										var tot = s.counts.error + s.counts.warning + s.counts.notice || 1;
										return el(
											'li',
											{ key: k, className: 'nvaa-pour__item' },
											el( 'span', { className: 'nvaa-pour__letter', 'aria-hidden': 'true' }, PRINCIPLES[ k ].charAt( 0 ) ),
											el(
												'div',
												{ className: 'nvaa-pour__body' },
												el( 'div', { className: 'nvaa-pour__row' }, el( 'strong', null, PRINCIPLES[ k ] ), el( 'span', null, fmtNumber( n ) ) ),
												el( 'div', { className: 'nvaa-bars__track', 'aria-hidden': 'true' }, el( 'div', { className: 'nvaa-bars__fill', style: { width: ( n / tot ) * 100 + '%' } } ) ),
												el( 'span', { className: 'nvaa-muted' }, PRINCIPLE_HELP[ k ] )
											)
										);
									} )
								)
							),
							el(
								Card,
								{ id: 'nvaa-types', title: __( 'By content type', D ) },
								el(
									'table',
									{ className: 'nvaa-table is-compact' },
									el( 'thead', null, el( 'tr', null, el( 'th', { scope: 'col' }, __( 'Type', D ) ), el( 'th', { scope: 'col' }, __( 'Checked', D ) ), el( 'th', { scope: 'col' }, __( 'Issues', D ) ), el( 'th', { scope: 'col' }, __( 'Score', D ) ) ) ),
									el(
										'tbody',
										null,
										Object.keys( s.by_type || {} ).map( function ( t ) {
											var row = s.by_type[ t ];
											return el(
												'tr',
												{ key: t },
												el(
													'th',
													{ scope: 'row' },
													el(
														'button',
														{
															type: 'button',
															className: 'nvaa-linkish',
															onClick: function () {
																props.setFilters( { post_type: t } );
																go( 'issues' );
															},
														},
														row.label
													)
												),
												el( 'td', null, fmtNumber( row.scanned ) ),
												el( 'td', null, fmtNumber( row.issues ) ),
												el( 'td', null, el( Badge, { score: row.score } ) )
											);
										} )
									)
								)
							)
						)
				  )
				: el(
						'div',
						{ className: 'nvaa-grid' },
						el(
							Card,
							{ id: 'nvaa-what', title: __( 'What gets checked', D ), className: 'is-wide' },
							el(
								'ul',
								{ className: 'nvaa-checklist' },
								Object.keys( CATEGORIES ).map( function ( k ) {
									var n = Object.keys( rules ).filter( function ( id ) {
										return rules[ id ].category === k;
									} ).length;
									return el( 'li', { key: k }, el( 'span', { className: 'dashicons dashicons-yes', 'aria-hidden': 'true' } ), CATEGORIES[ k ], el( 'span', { className: 'nvaa-muted' }, sprintf( _n( '%d check', '%d checks', n, D ), n ) ) );
								} )
							)
						)
				  )
		);
	}

	/* ================================================================ */
	/* Issues explorer                                                   */
	/* ================================================================ */

	function IssueList( props ) {
		var showIgnored = useState( false );
		var issues = props.issues || [];
		var visible = issues.filter( function ( i ) {
			return showIgnored[ 0 ] || ! i.ignored;
		} );
		var ignoredCount = issues.length - issues.filter( function ( i ) { return ! i.ignored; } ).length;

		// Group by rule so repeated problems collapse into one block.
		var groups = [];
		var index = {};
		visible.forEach( function ( i ) {
			if ( index[ i.rule ] === undefined ) {
				index[ i.rule ] = groups.length;
				groups.push( { rule: i.rule, severity: i.severity, title: i.title, help: i.help, wcag: i.wcag, items: [] } );
			}
			groups[ index[ i.rule ] ].items.push( i );
		} );
		var order = { error: 0, warning: 1, notice: 2 };
		groups.sort( function ( a, b ) {
			return order[ a.severity ] - order[ b.severity ] || b.items.length - a.items.length;
		} );

		return el(
			'div',
			{ className: 'nvaa-issuelist' },
			ignoredCount
				? el( ToggleControl, {
						label: sprintf( _n( 'Show %d ignored issue', 'Show %d ignored issues', ignoredCount, D ), ignoredCount ),
						checked: showIgnored[ 0 ],
						onChange: showIgnored[ 1 ],
						__nextHasNoMarginBottom: true,
				  } )
				: null,
			groups.length
				? groups.map( function ( g ) {
						var rule = ( props.rules || {} )[ g.rule ] || {};
						return el(
							'details',
							{ key: g.rule, className: 'nvaa-group is-' + g.severity, open: groups.length <= 4 },
							el(
								'summary',
								null,
								el( Sev, { severity: g.severity } ),
								el( 'strong', { className: 'nvaa-group__title' }, g.title ),
								el( 'span', { className: 'nvaa-group__n' }, '×' + g.items.length ),
								el( 'a', { className: 'nvaa-wcag', href: rule.url || '#', target: '_blank', rel: 'noopener noreferrer', onClick: function ( e ) { e.stopPropagation(); } }, 'WCAG ' + g.wcag + ( rule.level ? ' ' + rule.level : '' ), el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) )
							),
							el( 'p', { className: 'nvaa-group__help' }, g.help ),
							el(
								'ul',
								{ className: 'nvaa-issues' },
								g.items.map( function ( i, n ) {
									return el( IssueItem, { key: i.fp || n, issue: i, postId: props.postId, onChange: props.onChange } );
								} )
							)
						);
				  } )
				: el( Empty, { icon: 'yes-alt', title: __( 'No open issues on this page.', D ) } )
		);
	}

	function IssueItem( props ) {
		var i = props.issue;
		var busy = useState( false );
		var copied = useState( false );
		var ctx = i.context || {};

		function toggleIgnore() {
			busy[ 1 ]( true );
			api( '/posts/' + props.postId + '/ignore', { method: 'POST', data: { fp: i.fp, ignore: ! i.ignored } } )
				.then( function ( r ) {
					toast( i.ignored ? __( 'Issue restored.', D ) : __( 'Issue ignored. It no longer counts towards the score.', D ) );
					props.onChange( r );
				} )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}

		function copy() {
			if ( navigator.clipboard ) {
				navigator.clipboard.writeText( i.snippet ).then( function () {
					copied[ 1 ]( true );
					setTimeout( function () {
						copied[ 1 ]( false );
					}, 1500 );
				} );
			}
		}

		return el(
			'li',
			{ className: 'nvaa-issue' + ( i.ignored ? ' is-ignored' : '' ) },
			i.detail ? el( 'p', { className: 'nvaa-issue__detail' }, i.detail ) : null,
			ctx.fg && ctx.bg
				? el(
						'div',
						{ className: 'nvaa-swatches' },
						el( 'span', { className: 'nvaa-sample', style: { color: ctx.fg, background: ctx.bg } }, 'Aa' ),
						el( 'span', null, ctx.fg + ' / ' + ctx.bg + ' → ' + ctx.ratio + ':1' ),
						ctx.suggest
							? el(
									'span',
									{ className: 'nvaa-swatches__fix' },
									__( 'Try', D ) + ' ',
									el( 'span', { className: 'nvaa-sample', style: { color: ctx.suggest, background: ctx.bg } }, 'Aa' ),
									el( 'code', null, ctx.suggest )
							  )
							: null
				  )
				: null,
			i.snippet ? el( 'code', { className: 'nvaa-snippet' }, i.snippet ) : null,
			el(
				'div',
				{ className: 'nvaa-issue__actions' },
				i.snippet ? el( Button, { variant: 'link', onClick: copy }, copied[ 0 ] ? __( 'Copied', D ) : __( 'Copy HTML', D ) ) : null,
				ctx.attachment_id && config.canUpload ? el( 'a', { href: config.mediaEditBase + ctx.attachment_id }, __( 'Edit image in media library', D ) ) : null,
				i.fp && props.postId
					? el( Button, { variant: 'link', isBusy: busy[ 0 ], disabled: busy[ 0 ], onClick: toggleIgnore }, i.ignored ? __( 'Restore', D ) : __( 'Ignore (false positive)', D ) )
					: null
			)
		);
	}

	function PostRow( props ) {
		var p = props.post;
		var open = props.open;
		var detail = useState( null );
		var busy = useState( false );
		var err = useState( '' );

		useEffect(
			function () {
				if ( ! open || detail[ 0 ] ) {
					return;
				}
				api( '/posts/' + p.id )
					.then( detail[ 1 ] )
					.catch( function ( e ) {
						err[ 1 ]( errorText( e ) );
					} );
			},
			[ open ]
		);

		function rescan() {
			busy[ 1 ]( true );
			api( '/posts/' + p.id, { method: 'POST' } )
				.then( function ( r ) {
					detail[ 1 ]( r );
					props.onUpdate( p.id, r );
					toast( sprintf( __( 'Rechecked. New score: %d', D ), r.score ) );
				} )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}

		var rowId = 'nvaa-row-' + p.id;
		return el(
			Fragment,
			null,
			el(
				'tr',
				{ className: 'nvaa-row' + ( open ? ' is-open' : '' ), id: 'post-' + p.id },
				el( 'td', { className: 'nvaa-col-score' }, el( Badge, { score: p.score } ) ),
				el(
					'th',
					{ scope: 'row', className: 'nvaa-col-title' },
					el(
						'button',
						{ type: 'button', className: 'nvaa-row__toggle', 'aria-expanded': open, 'aria-controls': rowId, onClick: props.onToggle },
						el( 'span', { className: 'dashicons dashicons-arrow-' + ( open ? 'down' : 'right' ) + '-alt2', 'aria-hidden': 'true' } ),
						p.title
					),
					el(
						'span',
						{ className: 'nvaa-row__meta' },
						p.typeLabel,
						p.status !== 'publish' ? ' · ' + p.status : '',
						p.ignored ? ' · ' + sprintf( _n( '%d ignored', '%d ignored', p.ignored, D ), p.ignored ) : ''
					)
				),
				el( 'td', { className: 'nvaa-col-counts' }, el( Chips, { counts: p.counts } ) ),
				el( 'td', { className: 'nvaa-col-date' }, el( 'span', { title: fmtDate( p.scanned, true ) }, timeAgo( p.scanned ) ) ),
				el(
					'td',
					{ className: 'nvaa-col-actions' },
					p.editLink ? el( 'a', { href: p.editLink, className: 'nvaa-iconlink', title: __( 'Edit', D ) }, el( 'span', { className: 'dashicons dashicons-edit', 'aria-hidden': 'true' } ), el( 'span', { className: 'screen-reader-text' }, sprintf( __( 'Edit “%s”', D ), p.title ) ) ) : null,
					p.viewLink ? el( 'a', { href: p.viewLink, className: 'nvaa-iconlink', title: __( 'View', D ), target: '_blank', rel: 'noopener noreferrer' }, el( 'span', { className: 'dashicons dashicons-external', 'aria-hidden': 'true' } ), el( 'span', { className: 'screen-reader-text' }, sprintf( __( 'View “%s” (opens in a new tab)', D ), p.title ) ) ) : null,
					p.viewLink && config.inspector ? el( 'a', { href: inspectUrl( p.viewLink ), className: 'nvaa-iconlink', title: __( 'Inspect live page', D ), target: '_blank', rel: 'noopener noreferrer' }, el( 'span', { className: 'dashicons dashicons-visibility', 'aria-hidden': 'true' } ), el( 'span', { className: 'screen-reader-text' }, sprintf( __( 'Inspect “%s” on the live site (opens in a new tab)', D ), p.title ) ) ) : null,
					el( Button, { icon: 'update', label: sprintf( __( 'Check “%s” again', D ), p.title ), isBusy: busy[ 0 ], disabled: busy[ 0 ], onClick: rescan, size: 'compact' } )
				)
			),
			open
				? el(
						'tr',
						{ className: 'nvaa-detail', id: rowId },
						el(
							'td',
							{ colSpan: 5 },
							err[ 0 ]
								? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] )
								: detail[ 0 ]
								? el( IssueList, {
										issues: detail[ 0 ].issues,
										rules: props.rules,
										postId: p.id,
										onChange: function ( r ) {
											detail[ 1 ]( r );
											props.onUpdate( p.id, r );
										},
								  } )
								: el( Spinner )
						)
				  )
				: null
		);
	}

	function Issues( props ) {
		var f = props.filters;
		var setFilters = props.setFilters;
		var rules = ( props.summary && props.summary.rules ) || {};
		var focusId = parseInt( props.arg, 10 ) || 0;

		var data = useState( null );
		var err = useState( '' );
		var page = useState( 1 );
		var openId = useState( focusId );
		var searchText = useState( f.search || '' );
		var search = useDebounced( searchText[ 0 ], 350 );

		useEffect(
			function () {
				setFilters( { search: search } );
			},
			[ search ]
		);

		useEffect(
			function () {
				page[ 1 ]( 1 );
			},
			[ f.rule, f.severity, f.post_type, f.search, f.show, f.orderby, f.order ]
		);

		var load = useCallback(
			function () {
				data[ 1 ]( null );
				var q = new URLSearchParams( {
					page: page[ 0 ],
					per_page: 20,
					rule: f.rule || '',
					severity: f.severity || '',
					post_type: f.post_type || '',
					search: f.search || '',
					show: focusId ? 'all' : f.show || 'issues',
					include: focusId || 0,
					orderby: f.orderby || 'score',
					order: f.order || 'asc',
				} );
				api( '/posts?' + q.toString() )
					.then( data[ 1 ] )
					.catch( function ( e ) {
						err[ 1 ]( errorText( e ) );
					} );
			},
			[ page[ 0 ], f.rule, f.severity, f.post_type, f.search, f.show, f.orderby, f.order, focusId ]
		);
		useEffect( load, [ load ] );

		useEffect(
			function () {
				if ( focusId && data[ 0 ] ) {
					var row = document.getElementById( 'post-' + focusId );
					if ( row ) {
						row.scrollIntoView( { block: 'center' } );
					}
				}
			},
			[ data[ 0 ] ]
		);

		var types = useMemo(
			function () {
				var by = ( props.summary && props.summary.by_type ) || {};
				return [ { value: '', label: __( 'All content types', D ) } ].concat(
					Object.keys( by ).map( function ( t ) {
						return { value: t, label: by[ t ].label };
					} )
				);
			},
			[ props.summary ]
		);

		var ruleOptions = [ { value: '', label: __( 'All problems', D ) } ].concat(
			Object.keys( rules )
				.filter( function ( id ) {
					return ( props.summary.disabled || [] ).indexOf( id ) === -1;
				} )
				.map( function ( id ) {
					var n = ( props.summary.by_rule || {} )[ id ];
					return { value: id, label: rules[ id ].title + ( n ? ' (' + n + ')' : '' ) };
				} )
		);

		function update( id, r ) {
			data[ 1 ]( function ( d ) {
				if ( ! d ) {
					return d;
				}
				return Object.assign( {}, d, {
					items: d.items.map( function ( p ) {
						return p.id === id ? Object.assign( {}, p, { score: r.score, counts: r.counts, ignored: r.ignored, scanned: r.scanned } ) : p;
					} ),
				} );
			} );
			props.reload();
		}

		function sortBy( key ) {
			if ( f.orderby === key ) {
				setFilters( { order: f.order === 'asc' ? 'desc' : 'asc' } );
			} else {
				setFilters( { orderby: key, order: key === 'scanned' ? 'desc' : 'asc' } );
			}
		}

		function SortHead( p ) {
			var on = ( f.orderby || 'score' ) === p.k;
			return el(
				'th',
				{ scope: 'col', className: p.className, 'aria-sort': on ? ( f.order === 'desc' ? 'descending' : 'ascending' ) : 'none' },
				el(
					'button',
					{ type: 'button', className: 'nvaa-sort', onClick: function () { sortBy( p.k ); } },
					p.label,
					el( 'span', { className: 'nvaa-sort__arrow', 'aria-hidden': 'true' }, on ? ( f.order === 'desc' ? '↓' : '↑' ) : '↕' )
				)
			);
		}

		var active = [ f.rule, f.severity, f.post_type, f.search ].filter( Boolean ).length;

		return el(
			'div',
			{ className: 'nvaa-issues-page' },
			el(
				'div',
				{ className: 'nvaa-toolbar nvaa-card' },
				el(
					'div',
					{ className: 'nvaa-toolbar__search' },
					el( TextControl, {
						label: __( 'Search pages', D ),
						hideLabelFromVision: true,
						placeholder: __( 'Search by title…', D ),
						value: searchText[ 0 ],
						onChange: searchText[ 1 ],
						type: 'search',
						__nextHasNoMarginBottom: true,
					} )
				),
				el( SelectControl, { label: __( 'Problem', D ), value: f.rule || '', options: ruleOptions, onChange: function ( v ) { setFilters( { rule: v } ); }, __nextHasNoMarginBottom: true } ),
				el( SelectControl, {
					label: __( 'Severity', D ),
					value: f.severity || '',
					options: [ { value: '', label: __( 'Any severity', D ) } ].concat( SEVERITIES.map( function ( s ) { return { value: s, label: sprintf( __( 'Has %s', D ), SEV_PLURAL[ s ].toLowerCase() ) }; } ) ),
					onChange: function ( v ) {
						setFilters( { severity: v } );
					},
					__nextHasNoMarginBottom: true,
				} ),
				el( SelectControl, { label: __( 'Type', D ), value: f.post_type || '', options: types, onChange: function ( v ) { setFilters( { post_type: v } ); }, __nextHasNoMarginBottom: true } ),
				el( Segmented, {
					label: __( 'Show', D ),
					value: f.show || 'issues',
					onChange: function ( v ) {
						setFilters( { show: v } );
					},
					options: [
						{ value: 'issues', label: __( 'With problems', D ) },
						{ value: 'clean', label: __( 'Clean', D ) },
						{ value: 'all', label: __( 'All', D ) },
					],
				} ),
				active
					? el(
							Button,
							{
								variant: 'tertiary',
								onClick: function () {
									searchText[ 1 ]( '' );
									setFilters( { rule: '', severity: '', post_type: '', search: '' } );
								},
							},
							sprintf( _n( 'Clear %d filter', 'Clear %d filters', active, D ), active )
					  )
					: null
			),
			focusId
				? el(
						Notice,
						{ status: 'info', isDismissible: false, className: 'nvaa-rulehelp' },
						__( 'Showing one page.', D ) + ' ',
						el( 'a', { href: '#/issues' }, __( 'Show all pages', D ) )
				  )
				: null,
			f.rule && rules[ f.rule ]
				? el(
						Notice,
						{ status: 'info', isDismissible: true, onRemove: function () { setFilters( { rule: '' } ); }, className: 'nvaa-rulehelp' },
						el( 'strong', null, rules[ f.rule ].title + '. ' ),
						rules[ f.rule ].help
				  )
				: null,
			err[ 0 ] ? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] ) : null,
			el(
				'div',
				{ className: 'nvaa-card is-flush' },
				! data[ 0 ]
					? el( 'div', { className: 'nvaa-loading-block' }, el( Spinner ) )
					: data[ 0 ].items.length === 0
					? el( Empty, {
							icon: props.summary.scanned ? 'yes-alt' : 'search',
							title: props.summary.scanned ? __( 'Nothing matches these filters.', D ) : __( 'Nothing has been checked yet.', D ),
							text: props.summary.scanned ? '' : __( 'Run a scan from the Overview tab.', D ),
					  } )
					: el(
							Fragment,
							null,
							el( 'p', { className: 'nvaa-tablemeta nvaa-muted', 'aria-live': 'polite' }, sprintf( _n( '%d page', '%d pages', data[ 0 ].total, D ), data[ 0 ].total ) ),
							el(
								'table',
								{ className: 'nvaa-table' },
								el(
									'thead',
									null,
									el(
										'tr',
										null,
										SortHead( { k: 'score', label: __( 'Score', D ), className: 'nvaa-col-score' } ),
										SortHead( { k: 'title', label: __( 'Page', D ), className: 'nvaa-col-title' } ),
										el( 'th', { scope: 'col', className: 'nvaa-col-counts' }, __( 'Problems', D ) ),
										SortHead( { k: 'scanned', label: __( 'Checked', D ), className: 'nvaa-col-date' } ),
										el( 'th', { scope: 'col', className: 'nvaa-col-actions' }, el( 'span', { className: 'screen-reader-text' }, __( 'Actions', D ) ) )
									)
								),
								el(
									'tbody',
									null,
									data[ 0 ].items.map( function ( p ) {
										return el( PostRow, {
											key: p.id,
											post: p,
											rules: rules,
											open: openId[ 0 ] === p.id,
											onToggle: function () {
												openId[ 1 ]( openId[ 0 ] === p.id ? 0 : p.id );
											},
											onUpdate: update,
										} );
									} )
								)
							),
							el( Pager, { page: page[ 0 ], pages: data[ 0 ].pages, onChange: page[ 1 ] } )
					  )
			)
		);
	}

	/* ================================================================ */
	/* Images                                                            */
	/* ================================================================ */

	function suggestAlt( filename, title ) {
		var base = ( title && ! /^(img|image|dsc|pxl|screenshot)?[\s_-]*\d+$/i.test( title ) ? title : filename || '' ).replace( /\.[a-z0-9]+$/i, '' );
		base = base
			.replace( /-\d+x\d+$/, '' )
			.replace( /-(scaled|rotated|e\d+)$/i, '' )
			.replace( /[_\-.]+/g, ' ' )
			.replace( /^(img|dsc|dscn|pxl|wp|screenshot|whatsapp image)\b/gi, '' )
			.replace( /\b\d{3,}\b/g, '' )
			.replace( /\s+/g, ' ' )
			.trim();
		if ( ! base ) {
			return '';
		}
		return base.charAt( 0 ).toUpperCase() + base.slice( 1 );
	}

	function ImageCard( props ) {
		var img = props.image;
		var draft = props.draft;
		var value = draft ? draft.alt : img.alt || '';
		var decorative = draft ? !! draft.decorative : !! img.decorative;
		var len = value.length;
		var hint = suggestAlt( img.filename, img.title );
		var id = 'nvaa-alt-' + img.id;

		return el(
			'li',
			{ className: 'nvaa-img' + ( draft ? ' is-dirty' : '' ) + ( props.saved ? ' is-saved' : '' ) },
			el(
				'div',
				{ className: 'nvaa-img__thumb' },
				el( 'img', { src: img.thumb, alt: '', loading: 'lazy' } ),
				img.usedIn ? el( 'span', { className: 'nvaa-img__used' }, sprintf( _n( 'In %d post', 'In %d posts', img.usedIn, D ), img.usedIn ) ) : null,
				props.saved ? el( 'span', { className: 'nvaa-img__ok' }, el( 'span', { className: 'dashicons dashicons-yes', 'aria-hidden': 'true' } ), __( 'Saved', D ) ) : null
			),
			el(
				'div',
				{ className: 'nvaa-img__body' },
				el( 'p', { className: 'nvaa-img__name', title: img.filename }, img.filename || img.title ),
				img.width ? el( 'p', { className: 'nvaa-muted nvaa-img__dims' }, img.width + ' × ' + img.height ) : null,
				el(
					'label',
					{ htmlFor: id, className: 'nvaa-img__label' },
					__( 'Alt text', D ),
					el( 'span', { className: 'nvaa-count' + ( len > 150 ? ' is-over' : '' ), 'aria-hidden': 'true' }, len + '/150' )
				),
				el( 'textarea', {
					id: id,
					className: 'nvaa-img__alt',
					rows: 2,
					value: value,
					disabled: decorative || ! img.canEdit,
					placeholder: __( 'What does the image show?', D ),
					onChange: function ( e ) {
						props.onDraft( img.id, { alt: e.target.value, decorative: false } );
					},
				} ),
				el(
					'div',
					{ className: 'nvaa-img__row' },
					hint && ! value && ! decorative
						? el(
								Button,
								{
									variant: 'link',
									onClick: function () {
										props.onDraft( img.id, { alt: hint, decorative: false } );
									},
								},
								sprintf( __( 'Use “%s”', D ), hint.length > 28 ? hint.slice( 0, 27 ) + '…' : hint )
						  )
						: el( 'span' ),
					el( CheckboxControl, {
						label: __( 'Decorative', D ),
						checked: decorative,
						disabled: ! img.canEdit,
						onChange: function ( v ) {
							props.onDraft( img.id, { alt: v ? '' : value, decorative: v } );
						},
						__nextHasNoMarginBottom: true,
					} )
				),
				el(
					'div',
					{ className: 'nvaa-img__actions' },
					el(
						Button,
						{
							variant: draft ? 'primary' : 'secondary',
							size: 'compact',
							disabled: ! draft || props.busy || ( ! decorative && ! value.trim() ),
							isBusy: props.busy,
							onClick: function () {
								props.onSave( [ img.id ] );
							},
						},
						__( 'Save', D )
					),
					img.editLink ? el( 'a', { href: img.editLink, className: 'nvaa-muted' }, __( 'Details', D ) ) : null
				)
			)
		);
	}

	function Images() {
		var filter = useState( 'missing' );
		var searchText = useState( '' );
		var search = useDebounced( searchText[ 0 ], 350 );
		var page = useState( 1 );
		var data = useState( null );
		var err = useState( '' );
		var drafts = useState( {} );
		var saved = useState( {} );
		var busy = useState( false );
		var applyPosts = useState( true );

		var load = useCallback(
			function () {
				data[ 1 ]( null );
				var q = new URLSearchParams( { page: page[ 0 ], per_page: 24, filter: filter[ 0 ], search: search } );
				api( '/media?' + q.toString() )
					.then( data[ 1 ] )
					.catch( function ( e ) {
						err[ 1 ]( errorText( e ) );
					} );
			},
			[ page[ 0 ], filter[ 0 ], search ]
		);
		useEffect( load, [ load ] );
		useEffect(
			function () {
				page[ 1 ]( 1 );
			},
			[ filter[ 0 ], search ]
		);

		function setDraft( id, d ) {
			drafts[ 1 ]( function ( all ) {
				var n = Object.assign( {}, all );
				n[ id ] = d;
				return n;
			} );
		}

		function save( ids ) {
			var items = ids
				.map( function ( id ) {
					var d = drafts[ 0 ][ id ];
					return d && ( d.decorative || d.alt.trim() ) ? { id: id, alt: d.alt, decorative: !! d.decorative } : null;
				} )
				.filter( Boolean );
			if ( ! items.length ) {
				return;
			}
			busy[ 1 ]( true );
			api( '/media/bulk', { method: 'POST', data: { items: items, apply_posts: applyPosts[ 0 ] } } )
				.then( function ( r ) {
					var done = {};
					r.saved.forEach( function ( s ) {
						done[ s.id ] = true;
					} );
					saved[ 1 ]( function ( all ) {
						return Object.assign( {}, all, done );
					} );
					drafts[ 1 ]( function ( all ) {
						var n = Object.assign( {}, all );
						Object.keys( done ).forEach( function ( id ) {
							delete n[ id ];
						} );
						return n;
					} );
					var msg = sprintf( _n( '%d image saved.', '%d images saved.', r.saved.length, D ), r.saved.length );
					if ( r.postsUpdated ) {
						msg += ' ' + sprintf( _n( 'Alt text filled into %d post.', 'Alt text filled into %d posts.', r.postsUpdated, D ), r.postsUpdated );
					}
					toast( msg );
					var errs = Object.keys( r.errors || {} );
					if ( errs.length ) {
						toast( r.errors[ errs[ 0 ] ], 'error' );
					}
				} )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}

		function suggestAll() {
			( data[ 0 ] ? data[ 0 ].items : [] ).forEach( function ( img ) {
				if ( ! img.alt && ! drafts[ 0 ][ img.id ] && img.canEdit ) {
					var h = suggestAlt( img.filename, img.title );
					if ( h ) {
						setDraft( img.id, { alt: h, decorative: false } );
					}
				}
			} );
		}

		var dirtyIds = Object.keys( drafts[ 0 ] ).map( Number );

		return el(
			'div',
			{ className: 'nvaa-images' },
			el(
				'div',
				{ className: 'nvaa-toolbar nvaa-card' },
				el( Segmented, {
					label: __( 'Which images', D ),
					value: filter[ 0 ],
					onChange: filter[ 1 ],
					options: [
						{ value: 'missing', label: __( 'Missing alt text', D ) },
						{ value: 'all', label: __( 'All images', D ) },
						{ value: 'decorative', label: __( 'Decorative', D ) },
					],
				} ),
				el(
					'div',
					{ className: 'nvaa-toolbar__search' },
					el( TextControl, { label: __( 'Search images', D ), hideLabelFromVision: true, placeholder: __( 'Search images…', D ), value: searchText[ 0 ], onChange: searchText[ 1 ], type: 'search', __nextHasNoMarginBottom: true } )
				),
				el( ToggleControl, {
					label: __( 'Also fill into posts that use the image', D ),
					help: __( 'Only where the image has no alt text. Existing alt text is never overwritten.', D ),
					checked: applyPosts[ 0 ],
					onChange: applyPosts[ 1 ],
					__nextHasNoMarginBottom: true,
				} ),
				filter[ 0 ] === 'missing' ? el( Button, { variant: 'secondary', icon: 'lightbulb', onClick: suggestAll }, __( 'Suggest from file names', D ) ) : null
			),
			err[ 0 ] ? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] ) : null,
			! data[ 0 ]
				? el( 'div', { className: 'nvaa-loading-block' }, el( Spinner ) )
				: data[ 0 ].items.length === 0
				? el( 'div', { className: 'nvaa-card' }, el( Empty, { icon: 'format-image', title: filter[ 0 ] === 'missing' ? __( 'Every image has alt text or is marked decorative.', D ) : __( 'No images found.', D ) } ) )
				: el(
						Fragment,
						null,
						el( 'p', { className: 'nvaa-muted', 'aria-live': 'polite' }, sprintf( _n( '%d image', '%d images', data[ 0 ].total, D ), data[ 0 ].total ) ),
						el(
							'ul',
							{ className: 'nvaa-imggrid' },
							data[ 0 ].items.map( function ( img ) {
								return el( ImageCard, {
									key: img.id,
									image: img,
									draft: drafts[ 0 ][ img.id ],
									saved: saved[ 0 ][ img.id ],
									busy: busy[ 0 ],
									onDraft: setDraft,
									onSave: save,
								} );
							} )
						),
						el( Pager, { page: page[ 0 ], pages: data[ 0 ].pages, onChange: page[ 1 ] } )
				  ),
			dirtyIds.length
				? el(
						'div',
						{ className: 'nvaa-savebar' },
						el( 'span', null, sprintf( _n( '%d unsaved change', '%d unsaved changes', dirtyIds.length, D ), dirtyIds.length ) ),
						el( Button, { variant: 'tertiary', onClick: function () { drafts[ 1 ]( {} ); } }, __( 'Discard', D ) ),
						el( Button, { variant: 'primary', isBusy: busy[ 0 ], disabled: busy[ 0 ], onClick: function () { save( dirtyIds ); } }, __( 'Save all', D ) )
				  )
				: null
		);
	}

	/* ================================================================ */
	/* Contrast checker                                                  */
	/* ================================================================ */

	function ColorField( props ) {
		var text = useState( props.value );
		useEffect(
			function () {
				text[ 1 ]( props.value );
			},
			[ props.value ]
		);
		var id = 'nvaa-color-' + props.name;
		return el(
			'div',
			{ className: 'nvaa-colorfield' },
			el( 'label', { htmlFor: id }, props.label ),
			el(
				'div',
				{ className: 'nvaa-colorfield__row' },
				el( 'input', {
					type: 'color',
					value: props.value,
					'aria-label': sprintf( __( '%s colour picker', D ), props.label ),
					onChange: function ( e ) {
						props.onChange( e.target.value );
					},
				} ),
				el( 'input', {
					id: id,
					type: 'text',
					className: 'nvaa-colorfield__text',
					value: text[ 0 ],
					spellCheck: false,
					onChange: function ( e ) {
						text[ 1 ]( e.target.value );
						var p = Contrast.parse( e.target.value );
						if ( p ) {
							props.onChange( Contrast.hex( p ) );
						}
					},
				} )
			),
			props.palette && props.palette.length
				? el(
						'div',
						{ className: 'nvaa-palette', role: 'group', 'aria-label': sprintf( __( 'Theme colours for %s', D ), props.label ) },
						props.palette.map( function ( p ) {
							var hex = Contrast.parse( p.color ) ? Contrast.hex( Contrast.parse( p.color ) ) : null;
							return hex
								? el( 'button', {
										key: p.slug,
										type: 'button',
										className: 'nvaa-palette__sw' + ( hex === props.value ? ' is-on' : '' ),
										style: { background: hex },
										title: p.slug + ' ' + hex,
										'aria-label': p.slug + ' ' + hex,
										'aria-pressed': hex === props.value,
										onClick: function () {
											props.onChange( hex );
										},
								  } )
								: null;
						} )
				  )
				: null
		);
	}

	function Pass( props ) {
		var ok = props.ratio + 0.005 >= props.need;
		return el(
			'li',
			{ className: 'nvaa-pass ' + ( ok ? 'is-ok' : 'is-fail' ) },
			el( 'span', { className: 'dashicons dashicons-' + ( ok ? 'yes-alt' : 'dismiss' ), 'aria-hidden': 'true' } ),
			el( 'span', { className: 'nvaa-pass__label' }, props.label ),
			el( 'span', { className: 'nvaa-pass__need' }, props.need + ':1' ),
			el( 'span', { className: 'screen-reader-text' }, ok ? __( 'passes', D ) : __( 'fails', D ) )
		);
	}

	function ContrastTool() {
		var fg = useState( '#767676' );
		var bg = useState( '#ffffff' );
		var palette = ( config.palette || [] ).filter( function ( p ) {
			return Contrast.parse( p.color );
		} );
		var f = Contrast.parse( fg[ 0 ] ) || [ 0, 0, 0 ];
		var b = Contrast.parse( bg[ 0 ] ) || [ 255, 255, 255 ];
		var ratio = Contrast.ratio( f, b );
		var shown = Math.floor( ratio * 100 ) / 100;
		var fixFg = ratio < 4.5 ? Contrast.suggest( f, b, 4.5 ) : ratio < 7 ? Contrast.suggest( f, b, 7 ) : null;
		var fixBg = ratio < 4.5 ? Contrast.suggest( b, f, 4.5 ) : null;

		var matrix = palette.slice( 0, 10 );

		return el(
			'div',
			{ className: 'nvaa-contrast' },
			el(
				'div',
				{ className: 'nvaa-grid' },
				el(
					Card,
					{ id: 'nvaa-cc', title: __( 'Contrast checker', D ), subtitle: __( 'Test any text and background colour against WCAG 1.4.3 and 1.4.6.', D ), className: 'is-wide' },
					el(
						'div',
						{ className: 'nvaa-cc' },
						el(
							'div',
							{ className: 'nvaa-cc__inputs' },
							el( ColorField, { name: 'fg', label: __( 'Text', D ), value: fg[ 0 ], onChange: fg[ 1 ], palette: palette } ),
							el(
								Button,
								{
									icon: 'image-flip-vertical',
									label: __( 'Swap colours', D ),
									className: 'nvaa-cc__swap',
									onClick: function () {
										var t = fg[ 0 ];
										fg[ 1 ]( bg[ 0 ] );
										bg[ 1 ]( t );
									},
								}
							),
							el( ColorField, { name: 'bg', label: __( 'Background', D ), value: bg[ 0 ], onChange: bg[ 1 ], palette: palette } )
						),
						el(
							'div',
							{ className: 'nvaa-cc__preview', style: { color: fg[ 0 ], background: bg[ 0 ] } },
							el( 'p', { className: 'nvaa-cc__large' }, __( 'Large text sample', D ) ),
							el( 'p', null, __( 'Normal text: the quick brown fox jumps over the lazy dog. Links, buttons and labels need enough contrast to be read by everyone.', D ) )
						),
						el(
							'div',
							{ className: 'nvaa-cc__result' },
							el(
								'p',
								{ className: 'nvaa-cc__ratio', 'aria-live': 'polite' },
								el( 'span', { className: 'nvaa-cc__num' }, shown.toFixed( 2 ) ),
								el( 'span', null, ':1' )
							),
							el(
								'ul',
								{ className: 'nvaa-passes' },
								el( Pass, { label: __( 'AA normal text', D ), need: 4.5, ratio: ratio } ),
								el( Pass, { label: __( 'AA large text', D ), need: 3, ratio: ratio } ),
								el( Pass, { label: __( 'AAA normal text', D ), need: 7, ratio: ratio } ),
								el( Pass, { label: __( 'AAA large text', D ), need: 4.5, ratio: ratio } ),
								el( Pass, { label: __( 'UI components & icons', D ), need: 3, ratio: ratio } )
							),
							fixFg || fixBg
								? el(
										'div',
										{ className: 'nvaa-cc__fix' },
										el( 'p', { className: 'nvaa-subhead' }, ratio < 4.5 ? __( 'Closest colours that pass AA', D ) : __( 'Closest colour that passes AAA', D ) ),
										fixFg
											? el(
													Button,
													{ variant: 'secondary', onClick: function () { fg[ 1 ]( fixFg ); } },
													el( 'span', { className: 'nvaa-sw', style: { background: fixFg }, 'aria-hidden': 'true' } ),
													sprintf( __( 'Text %s', D ), fixFg )
											  )
											: null,
										fixBg
											? el(
													Button,
													{ variant: 'secondary', onClick: function () { bg[ 1 ]( fixBg ); } },
													el( 'span', { className: 'nvaa-sw', style: { background: fixBg }, 'aria-hidden': 'true' } ),
													sprintf( __( 'Background %s', D ), fixBg )
											  )
											: null
								  )
								: null
						)
					)
				),
				matrix.length > 1
					? el(
							Card,
							{ id: 'nvaa-matrix', title: __( 'Your theme palette', D ), subtitle: __( 'Every text/background pair from your theme. Cells show the ratio; green pairs pass AA for normal text.', D ), className: 'is-wide' },
							el(
								'div',
								{ className: 'nvaa-matrix-wrap' },
								el(
									'table',
									{ className: 'nvaa-matrix' },
									el(
										'thead',
										null,
										el(
											'tr',
											null,
											el( 'th', { scope: 'col' }, el( 'span', { className: 'screen-reader-text' }, __( 'Text colour ↓ / background →', D ) ) ),
											matrix.map( function ( p ) {
												return el( 'th', { key: p.slug, scope: 'col' }, el( 'span', { className: 'nvaa-sw', style: { background: p.color }, 'aria-hidden': 'true' } ), el( 'span', { className: 'nvaa-matrix__name' }, p.slug ) );
											} )
										)
									),
									el(
										'tbody',
										null,
										matrix.map( function ( row ) {
											return el(
												'tr',
												{ key: row.slug },
												el( 'th', { scope: 'row' }, el( 'span', { className: 'nvaa-sw', style: { background: row.color }, 'aria-hidden': 'true' } ), el( 'span', { className: 'nvaa-matrix__name' }, row.slug ) ),
												matrix.map( function ( col ) {
													if ( col.slug === row.slug ) {
														return el( 'td', { key: col.slug, className: 'is-self' }, '—' );
													}
													var r = Contrast.ratio( Contrast.parse( row.color ), Contrast.parse( col.color ) );
													var cls = r >= 7 ? 'is-aaa' : r >= 4.5 ? 'is-aa' : r >= 3 ? 'is-large' : 'is-fail';
													return el(
														'td',
														{ key: col.slug, className: cls },
														el(
															'button',
															{
																type: 'button',
																style: { color: Contrast.hex( Contrast.parse( row.color ) ), background: Contrast.hex( Contrast.parse( col.color ) ) },
																title: sprintf( __( '%1$s on %2$s', D ), row.slug, col.slug ),
																onClick: function () {
																	fg[ 1 ]( Contrast.hex( Contrast.parse( row.color ) ) );
																	bg[ 1 ]( Contrast.hex( Contrast.parse( col.color ) ) );
																	window.scrollTo( { top: 0, behavior: 'smooth' } );
																},
															},
															( Math.floor( r * 10 ) / 10 ).toFixed( 1 )
														)
													);
												} )
											);
										} )
									)
								)
							),
							el(
								'ul',
								{ className: 'nvaa-matrix__legend' },
								el( 'li', null, el( 'span', { className: 'nvaa-key is-aaa' } ), __( 'AAA (7+)', D ) ),
								el( 'li', null, el( 'span', { className: 'nvaa-key is-aa' } ), __( 'AA (4.5+)', D ) ),
								el( 'li', null, el( 'span', { className: 'nvaa-key is-large' } ), __( 'Large text only (3+)', D ) ),
								el( 'li', null, el( 'span', { className: 'nvaa-key is-fail' } ), __( 'Fails', D ) )
							)
					  )
					: null
			)
		);
	}

	/* ================================================================ */
	/* Statement                                                         */
	/* ================================================================ */

	function Statement() {
		var form = useState( null );
		var err = useState( '' );
		var busy = useState( false );
		var result = useState( null );
		var preview = useState( '' );
		var debounced = useDebounced( form[ 0 ], 600 );

		useEffect( function () {
			api( '/statement' )
				.then( form[ 1 ] )
				.catch( function ( e ) {
					err[ 1 ]( errorText( e ) );
				} );
		}, [] );

		useEffect(
			function () {
				if ( ! debounced ) {
					return;
				}
				api( '/statement/preview', { method: 'POST', data: debounced } )
					.then( function ( r ) {
						preview[ 1 ]( r.html );
					} )
					.catch( function () {} );
			},
			[ debounced ]
		);

		if ( ! form[ 0 ] ) {
			return err[ 0 ] ? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] ) : el( Spinner );
		}
		var d = form[ 0 ];
		function set( k ) {
			return function ( v ) {
				var n = Object.assign( {}, d );
				n[ k ] = v;
				form[ 1 ]( n );
			};
		}

		function submit() {
			busy[ 1 ]( true );
			err[ 1 ]( '' );
			api( '/statement', { method: 'POST', data: d } )
				.then( function ( r ) {
					result[ 1 ]( r );
					form[ 1 ]( Object.assign( {}, d, { page_id: r.page_id, editLink: r.edit_link, viewLink: r.view_link, pageState: r.status } ) );
					toast( d.page_id ? __( 'Statement page updated.', D ) : __( 'Draft statement page created.', D ) );
				} )
				.catch( function ( e ) {
					err[ 1 ]( errorText( e ) );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}

		return el(
			'div',
			{ className: 'nvaa-split' },
			el(
				Card,
				{ id: 'nvaa-st-form', title: __( 'Accessibility statement', D ), subtitle: __( 'Answer a few questions. The page is created as a draft so you can review it first. Useful for the European Accessibility Act and similar laws.', D ) },
				d.pageState
					? el(
							Notice,
							{ status: d.pageState === 'publish' ? 'success' : 'info', isDismissible: false },
							d.pageState === 'publish' ? __( 'Your statement page is published.', D ) : __( 'Your statement page exists as a draft.', D ),
							' ',
							el( 'a', { href: d.editLink }, __( 'Edit page', D ) ),
							d.viewLink && d.pageState === 'publish' ? el( Fragment, null, ' · ', el( 'a', { href: d.viewLink }, __( 'View', D ) ) ) : null
					  )
					: null,
				el( 'div', { className: 'nvaa-form' },
					el( TextControl, { label: __( 'Page title', D ), value: d.page_title, onChange: set( 'page_title' ), __nextHasNoMarginBottom: true } ),
					el( TextControl, { label: __( 'Organization name', D ), value: d.organization, onChange: set( 'organization' ), required: true, __nextHasNoMarginBottom: true } ),
					el( 'div', { className: 'nvaa-form__2' },
						el( TextControl, { label: __( 'Contact email', D ), type: 'email', value: d.email, onChange: set( 'email' ), required: true, __nextHasNoMarginBottom: true } ),
						el( TextControl, { label: __( 'Phone (optional)', D ), value: d.phone, onChange: set( 'phone' ), __nextHasNoMarginBottom: true } )
					),
					el( 'div', { className: 'nvaa-form__2' },
						el( SelectControl, {
							label: __( 'Standard', D ),
							value: d.standard,
							onChange: set( 'standard' ),
							options: [
								{ value: '2.2-AA', label: 'WCAG 2.2 AA' },
								{ value: '2.1-AA', label: 'WCAG 2.1 AA (EN 301 549)' },
								{ value: '2.2-AAA', label: 'WCAG 2.2 AAA' },
							],
							__nextHasNoMarginBottom: true,
						} ),
						el( SelectControl, {
							label: __( 'Conformance', D ),
							value: d.status,
							onChange: set( 'status' ),
							options: [
								{ value: 'full', label: __( 'Fully conforms', D ) },
								{ value: 'partial', label: __( 'Partially conforms', D ) },
								{ value: 'non', label: __( 'Does not conform yet', D ) },
							],
							__nextHasNoMarginBottom: true,
						} )
					),
					el( 'div', { className: 'nvaa-form__2' },
						el( SelectControl, {
							label: __( 'How was it assessed?', D ),
							value: d.assessment,
							onChange: set( 'assessment' ),
							options: [
								{ value: 'self', label: __( 'Self-evaluation', D ) },
								{ value: 'external', label: __( 'External expert', D ) },
								{ value: 'both', label: __( 'Both', D ) },
							],
							__nextHasNoMarginBottom: true,
						} ),
						el( TextControl, { label: __( 'Response time (business days)', D ), type: 'number', min: 1, max: 60, value: d.response, onChange: set( 'response' ), __nextHasNoMarginBottom: true } )
					),
					el( TextareaControl, { label: __( 'Known limitations (one per line)', D ), value: d.known_issues, onChange: set( 'known_issues' ), rows: 3, __nextHasNoMarginBottom: true } ),
					el( TextareaControl, { label: __( 'Measures you take (one per line, optional)', D ), help: __( 'For example: accessibility is part of our content guidelines.', D ), value: d.measures, onChange: set( 'measures' ), rows: 3, __nextHasNoMarginBottom: true } ),
					el( TextareaControl, { label: __( 'Tested browsers and assistive technology (one per line, optional)', D ), value: d.compatible, onChange: set( 'compatible' ), rows: 2, __nextHasNoMarginBottom: true } )
				),
				err[ 0 ] ? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] ) : null,
				el(
					'div',
					{ className: 'nvaa-form-actions' },
					el( Button, { variant: 'primary', isBusy: busy[ 0 ], disabled: busy[ 0 ], onClick: submit }, d.pageState ? __( 'Update statement page', D ) : __( 'Create draft page', D ) )
				),
				el( 'p', { className: 'nvaa-muted' }, __( 'This generator gives you a solid starting point, not legal advice.', D ) )
			),
			el(
				Card,
				{ id: 'nvaa-st-prev', title: __( 'Live preview', D ), className: 'nvaa-preview-card' },
				preview[ 0 ] ? el( 'div', { className: 'nvaa-preview', dangerouslySetInnerHTML: { __html: preview[ 0 ] } } ) : el( Spinner )
			)
		);
	}

	/* ================================================================ */
	/* Settings                                                          */
	/* ================================================================ */

	var SETTINGS_SECTIONS = [
		{ name: 'general', title: __( 'General', D ), icon: 'admin-generic' },
		{ name: 'checks', title: __( 'Checks', D ), icon: 'yes-alt' },
		{ name: 'scoring', title: __( 'Scoring', D ), icon: 'chart-bar' },
		{ name: 'automation', title: __( 'Automation', D ), icon: 'clock' },
		{ name: 'frontend', title: __( 'Front-end fixes', D ), icon: 'superhero-alt' },
		{ name: 'interface', title: __( 'Interface', D ), icon: 'admin-appearance' },
		{ name: 'advanced', title: __( 'Advanced', D ), icon: 'admin-tools' },
	];

	var FIXES = [
		{ key: 'fix_skip_link', wcag: '2.4.1', title: __( 'Skip link', D ), help: __( 'Add a "Skip to content" link when the theme has none', D ) },
		{ key: 'fix_focus', wcag: '2.4.7', title: __( 'Focus ring', D ), help: __( 'Always show a clear outline around the focused element', D ) },
		{ key: 'fix_new_tab', wcag: '3.2.5', title: __( 'New tab warning', D ), help: __( 'Tell screen reader users when a link opens a new tab', D ) },
		{ key: 'fix_zoom', wcag: '1.4.4', title: __( 'Allow zoom', D ), help: __( 'Remove zoom blocking from the viewport tag', D ) },
		{ key: 'fix_reduced_motion', wcag: '2.3.3', title: __( 'Reduce motion', D ), help: __( 'Stop animations for visitors who prefer reduced motion', D ) },
		{ key: 'fix_underline', wcag: '1.4.1', title: __( 'Underline content links', D ), help: __( 'Make links in posts recognisable without colour', D ) },
	];

	function Field( props ) {
		return el(
			'div',
			{ className: 'nvaa-field' },
			el( 'div', { className: 'nvaa-field__label' }, el( 'strong', null, props.label ), props.help ? el( 'p', { className: 'nvaa-muted' }, props.help ) : null ),
			el( 'div', { className: 'nvaa-field__control' }, props.children )
		);
	}

	function Settings( props ) {
		var section = SETTINGS_SECTIONS.some( function ( s ) {
			return s.name === props.arg;
		} )
			? props.arg
			: 'general';
		var meta = useState( null );
		var form = useState( null );
		var saved = useState( null );
		var busy = useState( false );
		var err = useState( '' );
		var confirmReset = useState( false );
		var ruleFilter = useState( '' );
		var fileRef = useRef( null );

		useEffect( function () {
			api( '/settings' )
				.then( function ( r ) {
					meta[ 1 ]( r );
					form[ 1 ]( r.settings );
					saved[ 1 ]( JSON.stringify( r.settings ) );
				} )
				.catch( function ( e ) {
					err[ 1 ]( errorText( e ) );
				} );
		}, [] );

		var dirty = form[ 0 ] && saved[ 0 ] !== JSON.stringify( form[ 0 ] );

		useEffect(
			function () {
				function warn( e ) {
					if ( dirty ) {
						e.preventDefault();
						e.returnValue = '';
					}
				}
				window.addEventListener( 'beforeunload', warn );
				return function () {
					window.removeEventListener( 'beforeunload', warn );
				};
			},
			[ dirty ]
		);

		if ( ! form[ 0 ] ) {
			return err[ 0 ] ? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] ) : el( Spinner );
		}
		var s = form[ 0 ];
		var m = meta[ 0 ];

		function set( patch ) {
			form[ 1 ]( Object.assign( {}, s, patch ) );
		}
		function toggleIn( key, value, on ) {
			var list = new Set( s[ key ] );
			if ( on ) {
				list.add( value );
			} else {
				list.delete( value );
			}
			var p = {};
			p[ key ] = Array.from( list );
			set( p );
		}
		function applyServer( r ) {
			form[ 1 ]( r.settings );
			saved[ 1 ]( JSON.stringify( r.settings ) );
			if ( r.rules ) {
				meta[ 1 ]( Object.assign( {}, m, { rules: r.rules } ) );
			}
			props.onSaved();
		}
		function save() {
			busy[ 1 ]( true );
			api( '/settings', { method: 'POST', data: s } )
				.then( function ( r ) {
					applyServer( r );
					toast( __( 'Settings saved. Run a new scan to apply them to existing content.', D ) );
				} )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}
		function post( path, data, ok ) {
			busy[ 1 ]( true );
			return api( path, { method: 'POST', data: data || {} } )
				.then( ok )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}
		function importFile( e ) {
			var file = e.target.files && e.target.files[ 0 ];
			if ( ! file ) {
				return;
			}
			file.text().then( function ( txt ) {
				var json;
				try {
					json = JSON.parse( txt );
				} catch ( x ) {
					toast( __( 'That file is not valid JSON.', D ), 'error' );
					return;
				}
				post( '/settings/import', json, function ( r ) {
					applyServer( r );
					toast( __( 'Settings imported.', D ) );
				} );
			} );
			e.target.value = '';
		}

		var weightsExample = ( function () {
			var w = s.weights || {};
			return Math.max( 0, 100 - ( 2 * ( w.error || 0 ) + 3 * ( w.warning || 0 ) + 5 * ( w.notice || 0 ) ) );
		} )();

		var body;
		if ( section === 'general' ) {
			body = el(
				Fragment,
				null,
				el(
					Field,
					{ label: __( 'Content to check', D ), help: __( 'Public content types that use the editor.', D ) },
					Object.keys( m.postTypes ).map( function ( t ) {
						return el( CheckboxControl, { key: t, label: m.postTypes[ t ], checked: s.post_types.indexOf( t ) !== -1, onChange: function ( v ) { toggleIn( 'post_types', t, v ); }, __nextHasNoMarginBottom: true } );
					} )
				),
				el(
					Field,
					{ label: __( 'Statuses', D ), help: __( 'Drafts are useful to catch problems before they go live.', D ) },
					Object.keys( m.statuses ).map( function ( t ) {
						return el( CheckboxControl, { key: t, label: m.statuses[ t ], checked: s.statuses.indexOf( t ) !== -1, onChange: function ( v ) { toggleIn( 'statuses', t, v ); }, __nextHasNoMarginBottom: true } );
					} )
				),
				el(
					Field,
					{ label: __( 'Conformance target', D ), help: __( 'Level A turns off AA checks such as contrast. AAA adds the enhanced 7:1 contrast check.', D ) },
					el( Segmented, {
						label: __( 'Conformance target', D ),
						value: s.target_level,
						onChange: function ( v ) {
							set( { target_level: v } );
						},
						options: [
							{ value: 'A', label: 'A' },
							{ value: 'AA', label: __( 'AA (recommended)', D ) },
							{ value: 'AAA', label: 'AAA' },
						],
					} )
				)
			);
		} else if ( section === 'checks' ) {
			var rules = m.rules;
			var q = ruleFilter[ 0 ].toLowerCase();
			body = el(
				Fragment,
				null,
				el(
					'div',
					{ className: 'nvaa-rules-tools' },
					el( TextControl, { label: __( 'Filter checks', D ), hideLabelFromVision: true, placeholder: __( 'Filter checks…', D ), value: ruleFilter[ 0 ], onChange: ruleFilter[ 1 ], type: 'search', __nextHasNoMarginBottom: true } ),
					el( 'p', { className: 'nvaa-muted' }, sprintf( __( '%1$d of %2$d checks on', D ), Object.keys( rules ).length - s.disabled_rules.length, Object.keys( rules ).length ) )
				),
				Object.keys( m.categories ).map( function ( cat ) {
					var ids = Object.keys( rules ).filter( function ( id ) {
						return rules[ id ].category === cat && ( ! q || ( rules[ id ].title + ' ' + id + ' ' + rules[ id ].wcag ).toLowerCase().indexOf( q ) !== -1 );
					} );
					if ( ! ids.length ) {
						return null;
					}
					return el(
						'fieldset',
						{ key: cat, className: 'nvaa-rulegroup' },
						el( 'legend', null, m.categories[ cat ] ),
						el(
							'table',
							{ className: 'nvaa-table is-compact nvaa-ruletable' },
							el( 'thead', { className: 'screen-reader-text' }, el( 'tr', null, el( 'th', null, __( 'On', D ) ), el( 'th', null, __( 'Check', D ) ), el( 'th', null, __( 'Severity', D ) ) ) ),
							el(
								'tbody',
								null,
								ids.map( function ( id ) {
									var r = rules[ id ];
									var on = s.disabled_rules.indexOf( id ) === -1;
									var sev = ( s.severity_overrides || {} )[ id ] || r.defaultSeverity;
									return el(
										'tr',
										{ key: id, className: on ? '' : 'is-off' },
										el(
											'td',
											{ className: 'nvaa-ruletable__on' },
											el( ToggleControl, {
												label: el( 'span', { className: 'screen-reader-text' }, sprintf( __( 'Check “%s”', D ), r.title ) ),
												checked: on,
												onChange: function ( v ) {
													toggleIn( 'disabled_rules', id, ! v );
												},
												__nextHasNoMarginBottom: true,
											} )
										),
										el(
											'td',
											null,
											el( 'strong', null, r.title ),
											el( 'span', { className: 'nvaa-ruletable__meta' }, el( 'a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, 'WCAG ' + r.wcag + ' (' + r.level + ')', el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) ), ' · ', el( 'code', null, id ) ),
											el( 'span', { className: 'nvaa-ruletable__help' }, r.help )
										),
										el(
											'td',
											{ className: 'nvaa-ruletable__sev' },
											el( SelectControl, {
												label: sprintf( __( 'Severity of “%s”', D ), r.title ),
												hideLabelFromVision: true,
												value: sev,
												disabled: ! on,
												options: SEVERITIES.map( function ( x ) {
													return { value: x, label: SEV_LABEL[ x ] + ( x === r.defaultSeverity ? ' ' + __( '(default)', D ) : '' ) };
												} ),
												onChange: function ( v ) {
													var o = Object.assign( {}, s.severity_overrides || {} );
													if ( v === r.defaultSeverity ) {
														delete o[ id ];
													} else {
														o[ id ] = v;
													}
													set( { severity_overrides: o } );
												},
												__nextHasNoMarginBottom: true,
											} )
										)
									);
								} )
							)
						)
					);
				} )
			);
		} else if ( section === 'scoring' ) {
			body = el(
				Fragment,
				null,
				el( 'p', { className: 'nvaa-muted' }, __( 'Each page starts at 100. Every open issue removes points based on its severity. Ignored issues do not count.', D ) ),
				SEVERITIES.map( function ( sev ) {
					return el(
						Field,
						{ key: sev, label: sprintf( __( 'Points per %s', D ), SEV_LABEL[ sev ].toLowerCase() ) },
						el( RangeControl, {
							label: SEV_PLURAL[ sev ],
							hideLabelFromVision: true,
							value: ( s.weights || {} )[ sev ],
							min: 0,
							max: 30,
							onChange: function ( v ) {
								var w = Object.assign( {}, s.weights );
								w[ sev ] = v;
								set( { weights: w } );
							},
							__nextHasNoMarginBottom: true,
						} )
					);
				} ),
				el(
					'div',
					{ className: 'nvaa-example' },
					el( 'span', null, __( 'Example: a page with 2 errors, 3 warnings and 5 notices scores', D ) ),
					el( Badge, { score: weightsExample } )
				),
				el(
					Button,
					{
						variant: 'tertiary',
						onClick: function () {
							set( { weights: Object.assign( {}, m.defaults.weights ) } );
						},
					},
					__( 'Restore default weights', D )
				)
			);
		} else if ( section === 'automation' ) {
			body = el(
				Fragment,
				null,
				el( Field, { label: __( 'Check on save', D ), help: __( 'Re-check a post every time it is saved, so the report stays current.', D ) }, el( ToggleControl, { label: __( 'Check content automatically when it is saved', D ), checked: !! s.scan_on_save, onChange: function ( v ) { set( { scan_on_save: v } ); }, __nextHasNoMarginBottom: true } ) ),
				el(
					Field,
					{ label: __( 'Before publishing', D ), help: __( 'What the editor does when a post still has errors.', D ) },
					el( SelectControl, {
						label: __( 'Publish check', D ),
						hideLabelFromVision: true,
						value: s.publish_gate,
						onChange: function ( v ) {
							set( { publish_gate: v } );
						},
						options: [
							{ value: 'off', label: __( 'Do nothing', D ) },
							{ value: 'warn', label: __( 'Show the problems in the pre-publish panel', D ) },
							{ value: 'block', label: __( 'Block publishing until errors are fixed or ignored', D ) },
						],
						__nextHasNoMarginBottom: true,
					} )
				),
				el(
					Field,
					{ label: __( 'Scheduled scans', D ), help: __( 'Runs in the background with WP-Cron at about 3:00 site time. Each run adds a point to the trend chart.', D ) },
					el( Segmented, {
						label: __( 'Scheduled scans', D ),
						value: s.schedule,
						onChange: function ( v ) {
							set( { schedule: v } );
						},
						options: [
							{ value: 'off', label: __( 'Off', D ) },
							{ value: 'daily', label: __( 'Daily', D ) },
							{ value: 'weekly', label: __( 'Weekly', D ) },
						],
					} )
				),
				el(
					Field,
					{ label: __( 'Email report', D ), help: s.schedule === 'off' ? __( 'Turn on scheduled scans to receive reports.', D ) : __( 'A short summary after each scheduled scan.', D ) },
					el( ToggleControl, { label: __( 'Email a report after scheduled scans', D ), checked: !! s.email_report, disabled: s.schedule === 'off', onChange: function ( v ) { set( { email_report: v } ); }, __nextHasNoMarginBottom: true } ),
					s.email_report
						? el(
								Fragment,
								null,
								el( TextControl, { label: __( 'Recipients', D ), help: __( 'Comma separated. Leave empty to use the site admin email.', D ), placeholder: m.adminEmail, value: s.email_to, onChange: function ( v ) { set( { email_to: v } ); }, __nextHasNoMarginBottom: true } ),
								el( ToggleControl, { label: __( 'Only send when the score or error count changed', D ), checked: !! s.email_only_changes, onChange: function ( v ) { set( { email_only_changes: v } ); }, __nextHasNoMarginBottom: true } ),
								el(
									Button,
									{
										variant: 'secondary',
										disabled: busy[ 0 ] || dirty,
										onClick: function () {
											post( '/report/test', {}, function ( r ) {
												toast( sprintf( __( 'Test report sent to %s.', D ), r.sent ) );
											} );
										},
									},
									dirty ? __( 'Save first to send a test', D ) : __( 'Send a test report now', D )
								)
						  )
						: null
				)
			);
		} else if ( section === 'interface' ) {
			body = el(
				Fragment,
				null,
				el( Field, { label: __( 'Post lists', D ) }, el( ToggleControl, { label: __( 'Show a sortable score column in post and page lists', D ), checked: !! s.list_column, onChange: function ( v ) { set( { list_column: v } ); }, __nextHasNoMarginBottom: true } ) ),
				el( Field, { label: __( 'Dashboard', D ) }, el( ToggleControl, { label: __( 'Show an accessibility widget on the WordPress dashboard', D ), checked: !! s.dashboard_widget, onChange: function ( v ) { set( { dashboard_widget: v } ); }, __nextHasNoMarginBottom: true } ) ),
				el( Field, { label: __( 'Toolbar', D ) }, el( ToggleControl, { label: __( 'Show the page score in the admin toolbar when viewing your site', D ), help: __( 'Only visible to people who can edit that page.', D ), checked: !! s.admin_bar, onChange: function ( v ) { set( { admin_bar: v } ); }, __nextHasNoMarginBottom: true } ) ),
				el( Field, { label: __( 'Live inspector', D ), help: __( 'Adds "Check this page" to the toolbar on the front end. It checks the page as visitors see it, with a vision simulator, a tab order map and real colour contrast.', D ) }, el( ToggleControl, { label: __( 'Enable the on-page inspector for editors', D ), help: __( 'Shortcut on any page: Alt + Shift + A. Visitors never load it.', D ), checked: !! s.inspector, onChange: function ( v ) { set( { inspector: v } ); }, __nextHasNoMarginBottom: true } ) ),
				el( Field, { label: __( 'Command palette', D ) }, el( ToggleControl, { label: coreOwnsShortcut() ? __( 'Show the quick command and content search button', D ) : sprintf( __( 'Open a quick command and content search with %s', D ), IS_MAC ? '⌘K' : 'Ctrl+K' ), checked: !! s.command_palette, onChange: function ( v ) { set( { command_palette: v } ); }, __nextHasNoMarginBottom: true } ) )
			);
		} else if ( section === 'frontend' ) {
			body = el(
				Fragment,
				null,
				el( Notice, { status: 'info', isDismissible: false, className: 'nvaa-inline-notice' }, __( 'These small repairs run for every visitor. They patch common theme problems while you fix the theme itself. Each one is off until you switch it on, and switching it off undoes it.', D ) ),
				FIXES.map( function ( f ) {
					return el(
						Field,
						{ key: f.key, label: f.title, help: f.wcag ? 'WCAG ' + f.wcag : null },
						el( ToggleControl, { label: f.help, checked: !! s[ f.key ], onChange: function ( v ) { var p = {}; p[ f.key ] = v; set( p ); }, __nextHasNoMarginBottom: true } )
					);
				} ),
				el(
					Field,
					{ label: __( 'Check the result', D ) },
					el( 'a', { className: 'components-button is-secondary', href: inspectUrl( config.homeUrl ), target: '_blank', rel: 'noopener noreferrer' }, __( 'Open the home page with the inspector', D ), el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) )
				)
			);
		} else {
			body = el(
				Fragment,
				null,
				el( Field, { label: __( 'Extra vague link phrases', D ), help: __( 'One per line. Added to the built-in list in English, Turkish, German, Spanish and French.', D ) }, el( TextareaControl, { label: __( 'Phrases', D ), hideLabelFromVision: true, value: s.extra_vague_links, onChange: function ( v ) { set( { extra_vague_links: v } ); }, rows: 3, __nextHasNoMarginBottom: true } ) ),
				el( Field, { label: __( 'Skip these elements', D ), help: __( 'Simple selectors separated by spaces or commas: a tag (aside), a class (.ad-slot) or an id (#cookie-box). Content inside them is not checked.', D ) }, el( TextControl, { label: __( 'Selectors', D ), hideLabelFromVision: true, value: s.exclude_selectors, onChange: function ( v ) { set( { exclude_selectors: v } ); }, __nextHasNoMarginBottom: true } ) ),
				el( Field, { label: __( 'Headings needed after', D ), help: __( 'Content with at least this many words and no headings gets a notice. 0 turns it off.', D ) }, el( TextControl, { label: __( 'Words', D ), hideLabelFromVision: true, type: 'number', min: 0, max: 5000, value: s.min_words_headings, onChange: function ( v ) { set( { min_words_headings: parseInt( v, 10 ) || 0 } ); }, __nextHasNoMarginBottom: true } ) ),
				el( Field, { label: __( 'History length', D ), help: __( 'How many daily points the trend chart keeps.', D ) }, el( RangeControl, { label: __( 'Days', D ), hideLabelFromVision: true, value: s.history_size, min: 5, max: 365, onChange: function ( v ) { set( { history_size: v } ); }, __nextHasNoMarginBottom: true } ) ),
				el(
					Field,
					{ label: __( 'Import & export', D ), help: __( 'Copy your settings to another site. Email recipients are not exported.', D ) },
					el(
						'div',
						{ className: 'nvaa-btnrow' },
						el(
							Button,
							{
								variant: 'secondary',
								icon: 'download',
								onClick: function () {
									api( '/export?format=settings' ).then( download ).catch( function ( e ) { toast( errorText( e ), 'error' ); } );
								},
							},
							__( 'Export settings', D )
						),
						el( Button, { variant: 'secondary', icon: 'upload', onClick: function () { fileRef.current && fileRef.current.click(); } }, __( 'Import settings', D ) ),
						el( 'input', { type: 'file', accept: 'application/json,.json', ref: fileRef, className: 'screen-reader-text', tabIndex: -1, 'aria-hidden': 'true', onChange: importFile } )
					)
				),
				el(
					Field,
					{ label: __( 'Danger zone', D ) },
					el(
						'div',
						{ className: 'nvaa-btnrow' },
						el(
							Button,
							{
								variant: 'secondary',
								onClick: function () {
									post( '/history/clear', {}, function () {
										toast( __( 'History cleared.', D ) );
										props.onSaved();
									} );
								},
							},
							__( 'Clear score history', D )
						),
						el( Button, { variant: 'secondary', isDestructive: true, onClick: function () { confirmReset[ 1 ]( true ); } }, __( 'Reset all settings', D ) )
					)
				)
			);
		}

		return el(
			'div',
			{ className: 'nvaa-settings' },
			el(
				'nav',
				{ className: 'nvaa-subnav', 'aria-label': __( 'Settings sections', D ) },
				SETTINGS_SECTIONS.map( function ( sec ) {
					return el(
						'a',
						{ key: sec.name, href: '#/settings/' + sec.name, className: 'nvaa-subnav__item' + ( sec.name === section ? ' is-active' : '' ), 'aria-current': sec.name === section ? 'page' : undefined },
						el( 'span', { className: 'dashicons dashicons-' + sec.icon, 'aria-hidden': 'true' } ),
						sec.title
					);
				} )
			),
			el(
				'div',
				{ className: 'nvaa-settings__body' },
				el(
					Card,
					{ id: 'nvaa-set-' + section, title: ( SETTINGS_SECTIONS.filter( function ( x ) { return x.name === section; } )[ 0 ] || {} ).title },
					body
				)
			),
			el(
				'div',
				{ className: 'nvaa-savebar' + ( dirty ? ' is-dirty' : '' ) },
				el( 'span', null, dirty ? __( 'You have unsaved changes.', D ) : __( 'All changes saved.', D ) ),
				dirty ? el( Button, { variant: 'tertiary', onClick: function () { form[ 1 ]( JSON.parse( saved[ 0 ] ) ); } }, __( 'Discard', D ) ) : null,
				el( Button, { variant: 'primary', onClick: save, isBusy: busy[ 0 ], disabled: busy[ 0 ] || ! dirty }, __( 'Save settings', D ) )
			),
			confirmReset[ 0 ]
				? el(
						Modal,
						{ title: __( 'Reset all settings?', D ), onRequestClose: function () { confirmReset[ 1 ]( false ); }, size: 'small' },
						el( 'p', null, __( 'Every setting goes back to its default. Scan results, ignored issues and history are kept.', D ) ),
						el(
							'div',
							{ className: 'nvaa-btnrow is-end' },
							el( Button, { variant: 'tertiary', onClick: function () { confirmReset[ 1 ]( false ); } }, __( 'Cancel', D ) ),
							el(
								Button,
								{
									variant: 'primary',
									isDestructive: true,
									onClick: function () {
										confirmReset[ 1 ]( false );
										post( '/settings/reset', {}, function ( r ) {
											applyServer( r );
											toast( __( 'Settings reset.', D ) );
										} );
									},
								},
								__( 'Reset', D )
							)
						)
				  )
				: null
		);
	}

	/* ================================================================ */
	/* Rule library                                                      */
	/* ================================================================ */

	var engine = window.nvaaEngine || null;

	// Why each rule matters, how to fix it and a before/after example.
	var RULE_DOCS = {
		'img-alt-missing': { why: __( 'Screen readers announce the file name or just "image", so blind visitors miss what the picture shows.', D ), fix: __( 'Select the image in the editor and fill in "Alternative text". For purely decorative images, mark them as decorative so the alt is empty.', D ), bad: '<img src="team.jpg">', good: '<img src="team.jpg" alt="Our five-person support team in the Istanbul office">' },
		'img-alt-filename': { why: __( '"IMG_4032.jpg" read aloud is noise. It tells nobody anything.', D ), fix: __( 'Replace the alt text with a short description of what matters in the image. The Image alt text tab can do this in bulk.', D ), bad: '<img alt="IMG_4032.jpg">', good: '<img alt="Red bicycle leaning on a blue door">' },
		'img-alt-long': { why: __( 'Long alt text cannot be paused or skimmed. Screen reader users have to listen to all of it.', D ), fix: __( 'Keep alt under about 150 characters and move the details into a caption or the text around the image.', D ), bad: '<img alt="This chart shows that in January sales were 10, in February…">', good: '<img alt="Sales rose every month in 2025"><figcaption>…</figcaption>', },
		'img-alt-redundant': { why: __( 'The same sentence is read twice in a row.', D ), fix: __( 'Let the alt describe the picture and the caption add context, or leave the alt empty when the caption already describes it.', D ), bad: '<img alt="Sunset in Bodrum"><figcaption>Sunset in Bodrum</figcaption>', good: '<img alt="Orange sky over boats in the harbour"><figcaption>Sunset in Bodrum</figcaption>' },
		'link-empty': { why: __( 'A link with no name is announced as "link" or as its address. Nobody knows where it goes.', D ), fix: __( 'Give the link visible text, or alt text on the image inside it, or an aria-label on icon links.', D ), bad: '<a href="/cart"><svg>…</svg></a>', good: '<a href="/cart" aria-label="Shopping cart"><svg aria-hidden="true">…</svg></a>' },
		'link-vague': { why: __( 'Screen reader users often list all links on a page. Ten "Read more" links are impossible to tell apart.', D ), fix: __( 'Write link text that makes sense on its own, or add the topic in screen-reader-only text.', D ), bad: '<a href="/pricing">Click here</a>', good: '<a href="/pricing">See our pricing plans</a>' },
		'link-url-text': { why: __( 'A long address is read out character by character.', D ), fix: __( 'Use the page name as the link text instead of the raw URL.', D ), bad: '<a href="https://example.com/docs/setup">https://example.com/docs/setup</a>', good: '<a href="https://example.com/docs/setup">Setup guide</a>' },
		'link-new-window': { why: __( 'New tabs break the Back button. Visitors who cannot see the screen do not notice the change.', D ), fix: __( 'Say it in the link text, or turn on the "Announce links that open a new tab" fix.', D ), bad: '<a href="/terms" target="_blank">Terms</a>', good: '<a href="/terms" target="_blank">Terms <span class="screen-reader-text">(opens in a new tab)</span></a>' },
		'link-file': { why: __( 'People on a phone or a slow connection want to know before a big download starts.', D ), fix: __( 'Add the file type and size to the link text.', D ), bad: '<a href="/menu.pdf">Our menu</a>', good: '<a href="/menu.pdf">Our menu (PDF, 2 MB)</a>' },
		'link-redundant': { why: __( 'Keyboard users tab through the same destination twice.', D ), fix: __( 'Wrap the image and the text in one link, or remove one of the links.', D ), bad: '<a href="/p"><img alt="Product"></a> <a href="/p">Product</a>', good: '<a href="/p"><img alt=""> Product</a>' },
		'heading-empty': { why: __( 'Empty headings appear in the screen reader outline as blank entries.', D ), fix: __( 'Delete the empty heading block. Use spacing settings, not empty headings, for space.', D ), bad: '<h2></h2>', good: '<!-- remove it -->' },
		'heading-skip': { why: __( 'Headings are the table of contents for screen reader users. A jump from h2 to h4 suggests something is missing.', D ), fix: __( 'Change the heading level so each level follows the one above it. Use font size settings for looks.', D ), bad: '<h2>Plans</h2><h4>Basic</h4>', good: '<h2>Plans</h2><h3>Basic</h3>' },
		'heading-missing': { why: __( 'Long text without headings is a wall that cannot be scanned or navigated.', D ), fix: __( 'Break the content into sections with h2 headings.', D ), bad: '<p>…</p><p>…</p><p>…</p>', good: '<h2>Getting started</h2><p>…</p><h2>Pricing</h2><p>…</p>' },
		'list-fake': { why: __( 'Lines that start with "-" or "1." look like a list but are announced as plain paragraphs, with no count.', D ), fix: __( 'Convert the paragraphs into a List block.', D ), bad: '<p>- Apples</p><p>- Pears</p>', good: '<ul><li>Apples</li><li>Pears</li></ul>' },
		'table-headers': { why: __( 'Without header cells a screen reader cannot say which column a value belongs to.', D ), fix: __( 'In the Table block, turn on "Header section", or use th elements for the first row.', D ), bad: '<table><tr><td>Plan</td><td>Price</td></tr>…', good: '<table><thead><tr><th>Plan</th><th>Price</th></tr></thead>…' },
		'text-justified': { why: __( 'Justified text creates uneven gaps that make reading hard for people with dyslexia.', D ), fix: __( 'Use left alignment (right for right-to-left languages).', D ), bad: '<p style="text-align:justify">', good: '<p>' },
		'contrast-low': { why: __( 'Pale text is unreadable for people with low vision, older eyes, or anyone on a phone in sunlight.', D ), fix: __( 'Pick a darker text colour or a lighter background. The Contrast tab suggests the closest colour that passes.', D ), bad: '<p style="color:#aaa">', good: '<p style="color:#595959">' },
		'contrast-enhanced': { why: __( 'AAA contrast (7:1) helps people with moderately low vision read comfortably.', D ), fix: __( 'Only needed when your target is AAA. Darken the text further.', D ), bad: 'color:#767676 on #fff (4.5:1)', good: 'color:#595959 on #fff (7:1)' },
		'button-empty': { why: __( 'Icon-only buttons are announced as just "button".', D ), fix: __( 'Add visible text, or an aria-label that says what the button does.', D ), bad: '<button><svg>…</svg></button>', good: '<button aria-label="Close menu"><svg aria-hidden="true">…</svg></button>' },
		'form-label': { why: __( 'Placeholders disappear while typing and are not reliable labels. Without a label, the field is a mystery.', D ), fix: __( 'Connect a label element to the field with for/id, or add aria-label.', D ), bad: '<input placeholder="Email">', good: '<label for="e">Email</label><input id="e" type="email">' },
		'iframe-title': { why: __( 'Screen readers announce frames by their title. Without one, visitors hear "frame" and nothing else.', D ), fix: __( 'Add a title attribute describing the embed, for example "Map of our shop".', D ), bad: '<iframe src="https://maps…">', good: '<iframe src="https://maps…" title="Map of our shop">' },
		'media-autoplay': { why: __( 'Sound that starts on its own talks over screen readers and startles people.', D ), fix: __( 'Turn off autoplay, or mute the video and show controls.', D ), bad: '<video autoplay src="…">', good: '<video controls src="…">' },
		'video-captions': { why: __( 'Deaf and hard of hearing visitors, and people watching without sound, need captions.', D ), fix: __( 'Upload a .vtt captions file in the Video block settings ("Text tracks").', D ), bad: '<video src="intro.mp4">', good: '<video src="intro.mp4"><track kind="captions" src="intro.vtt" srclang="en"></video>' },
		'aria-hidden-focusable': { why: __( 'Keyboard focus lands on something screen readers say does not exist.', D ), fix: __( 'Remove aria-hidden, or add tabindex="-1" to the controls inside it.', D ), bad: '<div aria-hidden="true"><a href="/">Home</a></div>', good: '<div aria-hidden="true"><a href="/" tabindex="-1">Home</a></div>' },
		'tabindex-positive': { why: __( 'A positive tabindex makes focus jump around the page in an order nobody expects.', D ), fix: __( 'Use tabindex="0" or remove it, and order the HTML the way you want people to move.', D ), bad: '<a tabindex="3">', good: '<a>' },
		'id-duplicate': { why: __( 'Labels and ARIA references point at the first matching id only, so the second field loses its label.', D ), fix: __( 'Give each element its own id. Watch out for copied HTML blocks and anchors.', D ), bad: '<input id="name"> … <input id="name">', good: '<input id="first-name"> … <input id="last-name">' },
		'page-lang': { why: __( 'Without a language a screen reader may read Turkish with English pronunciation.', D ), fix: __( 'Use language_attributes() on the html tag in your theme. Block themes do this already.', D ), bad: '<html>', good: '<html lang="tr-TR">' },
		'page-title': { why: __( 'The page title is the first thing announced and the label of the browser tab.', D ), fix: __( 'Add add_theme_support( \'title-tag\' ) to the theme.', D ), bad: '<title></title>', good: '<title>Pricing – Neatve</title>' },
		'viewport-zoom': { why: __( 'People with low vision pinch to zoom. Blocking it locks them out on phones.', D ), fix: __( 'Use only width=device-width, initial-scale=1 in the viewport tag, or turn on the "Allow zoom" fix.', D ), bad: '<meta name="viewport" content="width=device-width, user-scalable=no">', good: '<meta name="viewport" content="width=device-width, initial-scale=1">' },
		'skip-link': { why: __( 'Without a skip link, keyboard users tab through the whole menu on every page.', D ), fix: __( 'Turn on the skip link fix, or add a link to #main as the first thing in the header.', D ), bad: '<body><header>…40 links…</header>', good: '<body><a class="skip-link" href="#main">Skip to content</a>' },
		'landmark-main': { why: __( 'Landmarks let screen reader users jump straight to the content.', D ), fix: __( 'Wrap the content area in a main element. In block themes, set the Group block tag to <main>.', D ), bad: '<div id="content">', good: '<main id="content">' },
		'landmark-nav-name': { why: __( 'Two areas both called "navigation" cannot be told apart.', D ), fix: __( 'Give each nav an aria-label: "Main", "Footer", "Breadcrumb".', D ), bad: '<nav>…</nav><nav>…</nav>', good: '<nav aria-label="Main">…</nav><nav aria-label="Footer">…</nav>' },
		'h1-missing': { why: __( 'The h1 is where screen reader users expect the page to start.', D ), fix: __( 'Make sure the template outputs the post or page title as h1.', D ), bad: '<div class="title">Pricing</div>', good: '<h1>Pricing</h1>' },
		'h1-multiple': { why: __( 'Several h1s make it unclear what the page is about.', D ), fix: __( 'Keep the page title as the only h1 and turn the logo or widget titles into other elements.', D ), bad: '<h1>Logo</h1>…<h1>Pricing</h1>', good: '<p class="logo">Logo</p>…<h1>Pricing</h1>' },
		'target-size': { why: __( 'Tiny buttons are hard to hit with a finger, a tremor or a head pointer (new in WCAG 2.2).', D ), fix: __( 'Give icons and links in toolbars at least 24×24 px, or space them apart.', D ), bad: '.icon{width:16px;height:16px}', good: '.icon{min-width:24px;min-height:24px}' },
		'focus-hidden': { why: __( 'If focus is invisible, keyboard users are lost on the page.', D ), fix: __( 'Remove outline:none, or add a :focus-visible style, or turn on the focus ring fix.', D ), bad: 'a:focus{outline:none}', good: 'a:focus-visible{outline:3px solid #2145e6}' },
	};

	var LEVEL_RANK = { A: 1, AA: 2, AAA: 3 };

	function ruleActive( id, rule, settings ) {
		if ( ! settings ) {
			return { on: true };
		}
		if ( ( settings.disabled_rules || [] ).indexOf( id ) > -1 ) {
			return { on: false, why: 'user' };
		}
		var target = LEVEL_RANK[ settings.target_level ] || 2;
		var level = LEVEL_RANK[ rule.level ] || 1;
		if ( ( id === 'contrast-enhanced' && target < 3 ) || ( level > target && level < 3 ) ) {
			return { on: false, why: 'level' };
		}
		return { on: true };
	}

	function CodeBox( props ) {
		return el( 'div', { className: 'nvaa-code nvaa-code--' + props.kind }, el( 'span', { className: 'nvaa-code__label' }, props.kind === 'bad' ? __( 'Fails', D ) : __( 'Passes', D ) ), el( 'pre', null, el( 'code', null, props.code ) ) );
	}

	function RuleLibrary( props ) {
		var q = useState( '' );
		var cat = useState( '' );
		var scope = useState( '' );
		var openId = useState( props.arg || '' );
		var settings = useState( null );
		var busy = useState( '' );

		useEffect( function () {
			if ( config.canManage ) {
				api( '/settings' )
					.then( function ( r ) {
						settings[ 1 ]( r.settings );
					} )
					.catch( function () {} );
			}
		}, [] );

		var contentRules = ( props.summary && props.summary.rules ) || {};
		var all = [];
		Object.keys( contentRules ).forEach( function ( id ) {
			all.push( Object.assign( { id: id, scope: 'content' }, contentRules[ id ] ) );
		} );
		if ( engine ) {
			Object.keys( engine.rules ).forEach( function ( id ) {
				if ( contentRules[ id ] ) {
					return;
				}
				var r = engine.rules[ id ];
				all.push( { id: id, scope: 'page', severity: r.severity, wcag: r.wcag, level: r.level, principle: r.wcag.charAt( 0 ), category: 'page', title: r.title, help: r.help, url: engine.understanding( r.wcag ) } );
			} );
		}

		var needle = q[ 0 ].trim().toLowerCase();
		var list = all.filter( function ( r ) {
			if ( cat[ 0 ] && r.category !== cat[ 0 ] ) {
				return false;
			}
			if ( scope[ 0 ] && r.scope !== scope[ 0 ] ) {
				return false;
			}
			if ( needle ) {
				var doc = RULE_DOCS[ r.id ] || {};
				return ( r.title + ' ' + r.help + ' ' + r.wcag + ' ' + r.id + ' ' + ( doc.why || '' ) ).toLowerCase().indexOf( needle ) > -1;
			}
			return true;
		} );

		function saveRule( id, patch ) {
			var s = settings[ 0 ];
			if ( ! s ) {
				return;
			}
			var data = {};
			if ( 'on' in patch ) {
				var set = new Set( s.disabled_rules || [] );
				if ( patch.on ) {
					set.delete( id );
				} else {
					set.add( id );
				}
				data.disabled_rules = Array.from( set );
			}
			if ( 'severity' in patch ) {
				var o = Object.assign( {}, s.severity_overrides || {} );
				if ( patch.severity === contentRules[ id ].defaultSeverity ) {
					delete o[ id ];
				} else {
					o[ id ] = patch.severity;
				}
				data.severity_overrides = o;
			}
			busy[ 1 ]( id );
			api( '/settings', { method: 'POST', data: data } )
				.then( function ( r ) {
					settings[ 1 ]( r.settings );
					props.onSaved();
					toast( __( 'Rule updated. Run a new scan to apply it to existing content.', D ) );
				} )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( '' );
				} );
		}

		var cats = Object.assign( {}, CATEGORIES, { page: __( 'Whole page', D ) } );

		return el(
			'div',
			{ className: 'nvaa-library' },
			el(
				'div',
				{ className: 'nvaa-library__intro' },
				el( 'h2', null, __( 'Rule library', D ) ),
				el( 'p', { className: 'nvaa-muted' }, sprintf( __( '%1$d checks: %2$d run on your content when it is saved or scanned, %3$d run on live pages in the inspector and the template scan.', D ), all.length, all.filter( function ( r ) { return r.scope === 'content'; } ).length, all.filter( function ( r ) { return r.scope === 'page'; } ).length ) )
			),
			el(
				'div',
				{ className: 'nvaa-toolbar' },
				el( TextControl, { label: __( 'Search rules', D ), hideLabelFromVision: true, placeholder: __( 'Search rules, e.g. "contrast" or 1.4.3', D ), value: q[ 0 ], onChange: q[ 1 ], type: 'search', __nextHasNoMarginBottom: true } ),
				el( SelectControl, { label: __( 'Category', D ), hideLabelFromVision: true, value: cat[ 0 ], onChange: cat[ 1 ], options: [ { value: '', label: __( 'All categories', D ) } ].concat( Object.keys( cats ).map( function ( k ) { return { value: k, label: cats[ k ] }; } ) ), __nextHasNoMarginBottom: true } ),
				el( Segmented, { label: __( 'Where it runs', D ), value: scope[ 0 ], onChange: scope[ 1 ], options: [ { value: '', label: __( 'All', D ) }, { value: 'content', label: __( 'Content', D ) }, { value: 'page', label: __( 'Live page', D ) } ] } )
			),
			list.length
				? el(
						'ul',
						{ className: 'nvaa-rules' },
						list.map( function ( r ) {
							var docs = RULE_DOCS[ r.id ] || {};
							var state = r.scope === 'content' ? ruleActive( r.id, r, settings[ 0 ] ) : { on: true };
							var isOpen = openId[ 0 ] === r.id;
							return el(
								'li',
								{ key: r.id, className: 'nvaa-rule' + ( isOpen ? ' is-open' : '' ) + ( state.on ? '' : ' is-off' ) },
								el(
									'button',
									{ type: 'button', className: 'nvaa-rule__head', 'aria-expanded': isOpen, onClick: function () { openId[ 1 ]( isOpen ? '' : r.id ); } },
									el( Sev, { severity: r.severity } ),
									el( 'span', { className: 'nvaa-rule__title' }, r.title ),
									el( 'span', { className: 'nvaa-rule__meta' }, 'WCAG ' + r.wcag + ' · ' + r.level, r.scope === 'page' ? el( 'span', { className: 'nvaa-pill' }, __( 'Live page', D ) ) : null, ! state.on ? el( 'span', { className: 'nvaa-pill nvaa-pill--off' }, state.why === 'level' ? __( 'Above target', D ) : __( 'Off', D ) ) : null )
								),
								isOpen
									? el(
											'div',
											{ className: 'nvaa-rule__body' },
											docs.why ? el( 'p', null, el( 'strong', null, __( 'Why it matters: ', D ) ), docs.why ) : null,
											el( 'p', null, el( 'strong', null, __( 'How to fix: ', D ) ), docs.fix || r.help ),
											docs.bad ? el( 'div', { className: 'nvaa-code-pair' }, el( CodeBox, { kind: 'bad', code: docs.bad } ), el( CodeBox, { kind: 'good', code: docs.good } ) ) : null,
											el(
												'div',
												{ className: 'nvaa-rule__foot' },
												el( 'a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, sprintf( __( 'Understanding WCAG %s', D ), r.wcag ), el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) ),
												r.scope === 'content' ? el( 'a', { href: '#/issues', onClick: function () { props.setFilters( { rule: r.id, severity: '', search: '', show: 'issues' } ); } }, __( 'Pages with this problem', D ) ) : null,
												r.scope === 'content' && settings[ 0 ] && state.why !== 'level'
													? el(
															'div',
															{ className: 'nvaa-rule__controls' },
															el( SelectControl, {
																label: __( 'Severity', D ),
																value: r.severity,
																disabled: busy[ 0 ] === r.id,
																options: SEVERITIES.map( function ( s ) {
																	return { value: s, label: SEV_LABEL[ s ] + ( s === r.defaultSeverity ? ' ' + __( '(default)', D ) : '' ) };
																} ),
																onChange: function ( v ) {
																	saveRule( r.id, { severity: v } );
																},
																__nextHasNoMarginBottom: true,
															} ),
															el( ToggleControl, { label: __( 'Check for this', D ), checked: state.on, disabled: busy[ 0 ] === r.id, onChange: function ( v ) { saveRule( r.id, { on: v } ); }, __nextHasNoMarginBottom: true } )
													  )
													: null,
												r.scope === 'content' && state.why === 'level' ? el( 'span', { className: 'nvaa-muted' }, __( 'Raise the target level in Settings → Checks to use this rule.', D ) ) : null
											)
									  )
									: null
							);
						} )
				  )
				: el( Empty, { title: __( 'No rules match.', D ) } )
		);
	}

	/* ================================================================ */
	/* Template scan                                                     */
	/* ================================================================ */

	var TPL_KEY = 'nvaa-templates';

	function readTpl() {
		try {
			return JSON.parse( window.localStorage.getItem( TPL_KEY ) || 'null' );
		} catch ( e ) {
			return null;
		}
	}
	function writeTpl( v ) {
		try {
			window.localStorage.setItem( TPL_KEY, JSON.stringify( v ) );
		} catch ( e ) {}
	}

	function inspectUrl( url ) {
		return url + ( url.indexOf( '?' ) > -1 ? '&' : '?' ) + 'nvaa-inspect=1';
	}

	// Rules the active front-end fixes take care of.
	function fixedRules() {
		var map = { fix_skip_link: 'skip-link', fix_zoom: 'viewport-zoom', fix_new_tab: 'link-new-window', fix_focus: 'focus-hidden' };
		return ( config.fixesOn || [] )
			.map( function ( f ) {
				return map[ f ];
			} )
			.filter( Boolean );
	}

	function Templates() {
		var pages = config.templates || [];
		var stored = readTpl();
		var results = useState( stored && stored.results ? stored.results : {} );
		var when = useState( stored ? stored.t : 0 );
		var running = useState( '' );
		var picked = useState( pages.map( function ( p ) { return p.key; } ) );
		var openKey = useState( '' );

		function checkOne( p ) {
			return window
				.fetch( p.url, { credentials: 'same-origin', headers: { Accept: 'text/html' } } )
				.then( function ( r ) {
					return r.text().then( function ( t ) {
						return { status: r.status, html: t };
					} );
				} )
				.then( function ( res ) {
					var doc = new window.DOMParser().parseFromString( res.html, 'text/html' );
					var out = engine.run( doc, { live: false, disabled: fixedRules() } );
					return {
						status: res.status,
						score: out.score,
						counts: out.counts,
						issues: out.issues.map( function ( i ) {
							return { rule: i.rule, severity: i.severity, title: i.title, help: i.help, wcag: i.wcag, level: i.level, detail: i.detail, selector: i.selector, snippet: i.snippet };
						} ),
						headings: out.headings.length,
						landmarks: out.landmarks.map( function ( l ) {
							return l.role;
						} ),
					};
				} )
				.catch( function ( e ) {
					return { error: String( ( e && e.message ) || e ) };
				} );
		}

		function runAll() {
			if ( ! engine ) {
				return;
			}
			var todo = pages.filter( function ( p ) {
				return picked[ 0 ].indexOf( p.key ) > -1;
			} );
			var acc = {};
			var chain = Promise.resolve();
			todo.forEach( function ( p ) {
				chain = chain.then( function () {
					running[ 1 ]( p.key );
					return checkOne( p ).then( function ( r ) {
						acc[ p.key ] = r;
						results[ 1 ]( Object.assign( {}, acc ) );
					} );
				} );
			} );
			chain.then( function () {
				running[ 1 ]( '' );
				var t = Date.now() / 1000;
				when[ 1 ]( t );
				writeTpl( { t: t, results: acc } );
				toast( __( 'Template scan finished.', D ) );
			} );
		}

		var res = results[ 0 ];
		var done = pages.filter( function ( p ) {
			return res[ p.key ] && ! res[ p.key ].error;
		} );

		// Problems that show up on two or more templates most likely live
		// in the theme header, footer or sidebar.
		var shared = [];
		if ( done.length > 1 ) {
			var seen = {};
			done.forEach( function ( p ) {
				var mine = {};
				res[ p.key ].issues.forEach( function ( i ) {
					var k = i.rule + '|' + i.selector;
					if ( mine[ k ] ) {
						return;
					}
					mine[ k ] = 1;
					seen[ k ] = seen[ k ] || { issue: i, pages: [] };
					seen[ k ].pages.push( p.label );
				} );
			} );
			shared = Object.keys( seen )
				.map( function ( k ) {
					return seen[ k ];
				} )
				.filter( function ( x ) {
					return x.pages.length >= Math.max( 2, Math.ceil( done.length / 2 ) );
				} );
			shared.sort( function ( a, b ) {
				return SEVERITIES.indexOf( a.issue.severity ) - SEVERITIES.indexOf( b.issue.severity ) || b.pages.length - a.pages.length;
			} );
		}

		var avg = done.length
			? Math.round(
					done.reduce( function ( s, p ) {
						return s + res[ p.key ].score;
					}, 0 ) / done.length
			  )
			: null;

		return el(
			'div',
			{ className: 'nvaa-templates' },
			el(
				Card,
				{ className: 'nvaa-hero nvaa-hero--tpl' },
				el(
					'div',
					{ className: 'nvaa-hero__ring' },
					avg !== null ? el( ScoreRing, { score: avg, size: 120, caption: __( 'theme score', D ) } ) : el( 'span', { className: 'dashicons dashicons-admin-appearance nvaa-hero__icon', 'aria-hidden': 'true' } )
				),
				el(
					'div',
					{ className: 'nvaa-hero__text' },
					el( 'h2', null, __( 'Theme & template scan', D ) ),
					el( 'p', { className: 'nvaa-muted' }, __( 'Content scans only see what you write. This loads real pages of your site, header, menus and footer included, and checks the parts your theme controls: language, title, zoom, skip link, landmarks, heading outline, menus and forms.', D ) ),
					when[ 0 ] ? el( 'p', { className: 'nvaa-muted' }, sprintf( __( 'Last run %s.', D ), timeAgo( when[ 0 ] ) ) ) : null,
					el(
						'div',
						{ className: 'nvaa-btnrow' },
						el( Button, { variant: 'primary', icon: 'search', isBusy: !! running[ 0 ], disabled: !! running[ 0 ] || ! picked[ 0 ].length || ! engine, onClick: runAll }, running[ 0 ] ? __( 'Checking…', D ) : __( 'Scan templates', D ) ),
						config.inspector ? el( 'a', { className: 'components-button is-secondary', href: inspectUrl( config.homeUrl ), target: '_blank', rel: 'noopener noreferrer' }, __( 'Open the live inspector', D ), el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) ) : null
					),
					( config.fixesOn || [] ).length ? el( 'p', { className: 'nvaa-muted nvaa-small' }, __( 'Problems handled by your active front-end fixes are not counted.', D ) ) : null
				)
			),
			shared.length
				? el(
						Card,
						{ id: 'nvaa-shared-h', title: __( 'Found on most templates', D ), subtitle: __( 'These almost certainly come from the theme header, footer or sidebar. Fix them once and every page improves.', D ) },
						el(
							'ul',
							{ className: 'nvaa-shared' },
							shared.slice( 0, 12 ).map( function ( x, n ) {
								return el(
									'li',
									{ key: n },
									el( Sev, { severity: x.issue.severity } ),
									el( 'div', null, el( 'strong', null, x.issue.title ), x.issue.detail ? el( 'span', { className: 'nvaa-muted' }, ' · ' + x.issue.detail ) : null, el( 'code', { className: 'nvaa-snippet' }, x.issue.selector ) ),
									el( 'span', { className: 'nvaa-muted nvaa-small' }, sprintf( __( '%1$d of %2$d templates', D ), x.pages.length, done.length ) )
								);
							} )
						)
				  )
				: null,
			el(
				'div',
				{ className: 'nvaa-tpl-grid' },
				pages.map( function ( p ) {
					var r = res[ p.key ];
					var on = picked[ 0 ].indexOf( p.key ) > -1;
					var isRunning = running[ 0 ] === p.key;
					var isOpen = openKey[ 0 ] === p.key;
					return el(
						'section',
						{ key: p.key, className: 'nvaa-tpl' + ( isRunning ? ' is-running' : '' ) },
						el(
							'div',
							{ className: 'nvaa-tpl__head' },
							el( CheckboxControl, {
								label: p.label,
								checked: on,
								onChange: function ( v ) {
									picked[ 1 ]( v ? picked[ 0 ].concat( [ p.key ] ) : picked[ 0 ].filter( function ( k ) { return k !== p.key; } ) );
								},
								__nextHasNoMarginBottom: true,
							} ),
							isRunning ? el( Spinner ) : r && ! r.error ? el( Badge, { score: r.score } ) : null
						),
						el( 'p', { className: 'nvaa-tpl__url' }, el( 'a', { href: inspectUrl( p.url ), target: '_blank', rel: 'noopener noreferrer', title: __( 'Open with the inspector', D ) }, p.url.replace( /^https?:\/\/[^/]+/, '' ) || '/', el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) ) ),
						r && r.error ? el( Notice, { status: 'error', isDismissible: false }, r.error ) : null,
						r && ! r.error
							? el(
									Fragment,
									null,
									el(
										'div',
										{ className: 'nvaa-tpl__counts' },
										SEVERITIES.map( function ( s ) {
											return el( 'span', { key: s, className: 'nvaa-tcount is-' + s }, el( 'b', null, r.counts[ s ] ), ' ', ( r.counts[ s ] === 1 ? SEV_LABEL[ s ] : SEV_PLURAL[ s ] ).toLowerCase() );
										} ),
										r.status >= 400 && p.key !== '404' ? el( 'span', { className: 'nvaa-pill nvaa-pill--off' }, 'HTTP ' + r.status ) : null
									),
									r.issues.length
										? el(
												Button,
												{ variant: 'link', 'aria-expanded': isOpen, onClick: function () { openKey[ 1 ]( isOpen ? '' : p.key ); } },
												isOpen ? __( 'Hide problems', D ) : sprintf( _n( 'Show %d problem', 'Show %d problems', r.issues.length, D ), r.issues.length )
										  )
										: el( 'p', { className: 'nvaa-good-text' }, __( 'No template problems found.', D ) ),
									isOpen
										? el(
												'ul',
												{ className: 'nvaa-tpl__issues' },
												r.issues.slice( 0, 80 ).map( function ( i, n ) {
													return el(
														'li',
														{ key: n },
														el( Sev, { severity: i.severity } ),
														el( 'div', null, el( 'strong', null, i.title ), i.detail ? el( 'span', { className: 'nvaa-muted' }, ' · ' + i.detail ) : null, el( 'code', { className: 'nvaa-snippet' }, i.snippet ) )
													);
												} )
										  )
										: null
							  )
							: null
					);
				} )
			)
		);
	}

	/* ================================================================ */
	/* Command palette                                                   */
	/* ================================================================ */

	var IS_MAC = /Mac|iPhone|iPad/.test( window.navigator.platform || window.navigator.userAgent || '' );

	/**
	 * Whether WordPress shows its own command palette on this screen (6.9
	 * and newer). It then owns Cmd/Ctrl+K, and ours opens from its button.
	 */
	function coreOwnsShortcut() {
		return !! wp.coreCommands;
	}

	function CommandPalette( props ) {
		var q = useState( '' );
		var idx = useState( 0 );
		var found = useState( [] );
		var inputRef = useRef( null );
		var dq = useDebounced( q[ 0 ], 220 );

		useEffect( function () {
			var prev = document.activeElement;
			setTimeout( function () {
				inputRef.current && inputRef.current.focus();
			}, 0 );
			return function () {
				prev && prev.focus && prev.focus();
			};
		}, [] );

		useEffect(
			function () {
				var term = dq.trim();
				if ( term.length < 2 ) {
					found[ 1 ]( [] );
					return;
				}
				var live = true;
				api( '/posts?show=all&per_page=6&search=' + encodeURIComponent( term ) )
					.then( function ( r ) {
						if ( live ) {
							found[ 1 ]( r.items || [] );
						}
					} )
					.catch( function () {} );
				return function () {
					live = false;
				};
			},
			[ dq ]
		);

		var cmds = props.commands.concat(
			found[ 0 ].map( function ( p ) {
				return {
					id: 'post-' + p.id,
					group: __( 'Content', D ),
					label: p.title,
					hint: p.score === null || p.score === undefined ? __( 'not checked', D ) : sprintf( __( 'score %d', D ), p.score ),
					icon: 'media-text',
					run: function () {
						props.go( 'issues', String( p.id ) );
					},
				};
			} )
		);
		var term = q[ 0 ].trim().toLowerCase();
		var list = cmds.filter( function ( c ) {
			if ( c.id.indexOf( 'post-' ) === 0 ) {
				return true;
			}
			if ( ! term ) {
				return true;
			}
			var hay = ( c.label + ' ' + ( c.keywords || '' ) + ' ' + c.group ).toLowerCase();
			return term.split( /\s+/ ).every( function ( w ) {
				return hay.indexOf( w ) > -1;
			} );
		} );
		var current = Math.min( idx[ 0 ], Math.max( 0, list.length - 1 ) );

		function exec( c ) {
			props.onClose();
			setTimeout( c.run, 0 );
		}

		function onKey( e ) {
			if ( e.key === 'ArrowDown' ) {
				e.preventDefault();
				idx[ 1 ]( ( current + 1 ) % Math.max( 1, list.length ) );
			} else if ( e.key === 'ArrowUp' ) {
				e.preventDefault();
				idx[ 1 ]( ( current - 1 + list.length ) % Math.max( 1, list.length ) );
			} else if ( e.key === 'Enter' && list[ current ] ) {
				e.preventDefault();
				exec( list[ current ] );
			} else if ( e.key === 'Escape' ) {
				e.preventDefault();
				props.onClose();
			} else if ( e.key === 'Tab' ) {
				e.preventDefault();
			}
		}

		var lastGroup = '';
		return el(
			'div',
			{ className: 'nvaa-cmdk', onMouseDown: function ( e ) { if ( e.target === e.currentTarget ) { props.onClose(); } } },
			el(
				'div',
				{ className: 'nvaa-cmdk__box', role: 'dialog', 'aria-modal': 'true', 'aria-label': __( 'Command palette', D ) },
				el(
					'div',
					{ className: 'nvaa-cmdk__search' },
					el( 'span', { className: 'dashicons dashicons-search', 'aria-hidden': 'true' } ),
					el( 'input', {
						ref: inputRef,
						type: 'text',
						role: 'combobox',
						'aria-expanded': 'true',
						'aria-controls': 'nvaa-cmdk-list',
						'aria-activedescendant': list[ current ] ? 'nvaa-cmd-' + list[ current ].id : undefined,
						'aria-label': __( 'Type a command or search your content', D ),
						placeholder: __( 'Type a command or search your content…', D ),
						value: q[ 0 ],
						onChange: function ( e ) {
							q[ 1 ]( e.target.value );
							idx[ 1 ]( 0 );
						},
						onKeyDown: onKey,
					} ),
					el( 'kbd', null, 'Esc' )
				),
				el(
					'ul',
					{ className: 'nvaa-cmdk__list', id: 'nvaa-cmdk-list', role: 'listbox' },
					list.length
						? list.map( function ( c, n ) {
								var head = c.group !== lastGroup ? c.group : null;
								lastGroup = c.group;
								return el(
									Fragment,
									{ key: c.id },
									head ? el( 'li', { className: 'nvaa-cmdk__group', role: 'presentation' }, head ) : null,
									el(
										'li',
										{
											id: 'nvaa-cmd-' + c.id,
											role: 'option',
											'aria-selected': n === current,
											className: 'nvaa-cmdk__item' + ( n === current ? ' is-active' : '' ),
											onMouseMove: function () {
												if ( n !== current ) {
													idx[ 1 ]( n );
												}
											},
											onClick: function () {
												exec( c );
											},
										},
										el( 'span', { className: 'dashicons dashicons-' + ( c.icon || 'arrow-right-alt2' ), 'aria-hidden': 'true' } ),
										el( 'span', { className: 'nvaa-cmdk__label' }, c.label ),
										c.hint ? el( 'span', { className: 'nvaa-cmdk__hint' }, c.hint ) : null
									)
								);
						  } )
						: el( 'li', { className: 'nvaa-cmdk__empty', role: 'presentation' }, __( 'Nothing found.', D ) )
				),
				el( 'div', { className: 'nvaa-cmdk__foot', 'aria-hidden': 'true' }, el( 'span', null, el( 'kbd', null, '↑' ), el( 'kbd', null, '↓' ), ' ', __( 'to move', D ) ), el( 'span', null, el( 'kbd', null, '↵' ), ' ', __( 'to run', D ) ), coreOwnsShortcut() ? null : el( 'span', null, el( 'kbd', null, IS_MAC ? '⌘' : 'Ctrl' ), el( 'kbd', null, 'K' ), ' ', __( 'to toggle', D ) ) )
			)
		);
	}

	/* ================================================================ */
	/* Search & social                                                   */
	/* ================================================================ */

	var seoEngine = window.nvaaSeo || null;
	var SEO_KEY = 'nvaa-seo-scan';
	var SEO_ICON = { pass: '✓', warn: '!', fail: '✕', info: 'i' };
	var SEO_STATUS = { pass: __( 'Passed', D ), warn: __( 'Improve', D ), fail: __( 'Problem', D ), info: __( 'Note', D ) };

	function seoClip( t, n ) {
		t = String( t || '' );
		if ( t.length <= n ) {
			return t;
		}
		var c = t.slice( 0, n );
		var sp = c.lastIndexOf( ' ' );
		return ( sp > n * 0.6 ? c.slice( 0, sp ) : c ).replace( /[\s,;:.\-–—]+$/, '' ) + '…';
	}

	function seoHost( url ) {
		try {
			var u = new URL( url );
			return { host: u.hostname.replace( /^www\./, '' ), path: u.pathname.split( '/' ).filter( Boolean ) };
		} catch ( e ) {
			return { host: String( url || '' ), path: [] };
		}
	}

	function SerpPreview( props ) {
		var h = seoHost( props.url );
		var ctx = config.seo || {};
		return el(
			'div',
			{ className: 'nvaa-serp', role: 'group', 'aria-label': __( 'Search result preview', D ) },
			el(
				'div',
				{ className: 'nvaa-serp__site' },
				ctx.siteIcon ? el( 'img', { src: ctx.siteIcon, alt: '' } ) : el( 'span', { className: 'nvaa-serp__fav', 'aria-hidden': 'true' }, ( ctx.siteName || h.host || '?' ).charAt( 0 ) ),
				el( 'span', null, el( 'b', null, ctx.siteName || h.host ), el( 'small', null, [ 'https://' + h.host ].concat( h.path ).join( ' › ' ) ) )
			),
			el( 'div', { className: 'nvaa-serp__t' }, seoClip( props.title || __( '(no title)', D ), 60 ) ),
			el( 'div', { className: 'nvaa-serp__d' + ( props.description ? '' : ' is-none' ) }, props.description ? seoClip( props.description, 160 ) : __( 'No description: search engines will pick text from the page.', D ) )
		);
	}

	function SocialPreview( props ) {
		var h = seoHost( props.url );
		return el(
			'div',
			{ className: 'nvaa-social', role: 'group', 'aria-label': __( 'Social card preview', D ) },
			props.image ? el( 'img', { className: 'nvaa-social__img', src: props.image, alt: '' } ) : el( 'div', { className: 'nvaa-social__img is-none' }, el( 'span', { className: 'dashicons dashicons-format-image', 'aria-hidden': 'true' } ), __( 'No share image', D ) ),
			el( 'div', { className: 'nvaa-social__b' }, el( 'small', null, h.host.toUpperCase() ), el( 'b', null, seoClip( props.title, 90 ) ), el( 'span', null, seoClip( props.description, 120 ) ) )
		);
	}

	function LengthMeter( props ) {
		var len = ( props.value || '' ).length;
		var ok = len >= props.min && len <= props.max;
		var cls = ! len ? 'none' : ok ? 'good' : len > props.max ? 'poor' : 'fair';
		var tip = ! len ? __( 'Empty', D ) : ok ? __( 'Good length', D ) : len > props.max ? __( 'Too long: it will be cut off', D ) : __( 'A little short', D );
		return el(
			'div',
			{ className: 'nvaa-meter is-' + cls },
			el( 'span', { className: 'nvaa-meter__bar', 'aria-hidden': 'true' }, el( 'i', { style: { width: Math.min( 100, Math.round( ( len / props.max ) * 100 ) ) + '%' } } ) ),
			el( 'span', { className: 'nvaa-meter__txt' }, sprintf( __( '%1$d / %2$d', D ), len, props.max ), ' · ', tip, props.auto ? ' · ' + __( 'generated', D ) : '' )
		);
	}

	function CheckList( props ) {
		var groups = seoEngine ? seoEngine.groups : {};
		return el(
			'div',
			{ className: 'nvaa-chk-groups' },
			Object.keys( groups ).map( function ( g ) {
				var list = props.checks.filter( function ( c ) {
					return c.group === g;
				} );
				if ( ! list.length ) {
					return null;
				}
				return el(
					'div',
					{ key: g, className: 'nvaa-chk-group' },
					el( 'h4', null, groups[ g ] ),
					el(
						'ul',
						{ className: 'nvaa-chk' },
						list.map( function ( c, i ) {
							return el(
								'li',
								{ key: c.id + i, className: 'is-' + c.status },
								el( 'span', { className: 'nvaa-chk__ico', 'aria-hidden': 'true' }, SEO_ICON[ c.status ] ),
								el(
									'div',
									null,
									el( 'span', { className: 'screen-reader-text' }, SEO_STATUS[ c.status ] + ': ' ),
									el( 'strong', null, c.title ),
									c.detail ? el( 'code', null, seoClip( c.detail, 160 ) ) : null,
									c.help && c.status !== 'pass' ? el( 'p', { className: 'nvaa-muted' }, c.help ) : null
								)
							);
						} )
					)
				);
			} )
		);
	}

	function readSeo() {
		try {
			return JSON.parse( window.localStorage.getItem( SEO_KEY ) || 'null' );
		} catch ( e ) {
			return null;
		}
	}
	function writeSeo( v ) {
		try {
			window.localStorage.setItem( SEO_KEY, JSON.stringify( v ) );
		} catch ( e ) {}
	}

	/* ---------------- Site check ---------------- */

	function SeoSiteCheck() {
		// Search results and the 404 page are not meant to be listed.
		var pages = ( config.templates || [] ).filter( function ( p ) {
			return p.key !== 'search' && p.key !== '404';
		} );
		var stored = readSeo();
		var results = useState( stored && stored.results ? stored.results : {} );
		var when = useState( stored ? stored.t : 0 );
		var running = useState( '' );
		var openKey = useState( '' );

		function checkOne( p ) {
			return window
				.fetch( p.url, { credentials: 'same-origin', headers: { Accept: 'text/html' } } )
				.then( function ( r ) {
					return r.text().then( function ( t ) {
						return { status: r.status, html: t, url: r.url || p.url };
					} );
				} )
				.then( function ( res ) {
					var doc = new window.DOMParser().parseFromString( res.html, 'text/html' );
					var out = seoEngine.run( doc, { url: res.url } );
					return { status: res.status, score: out.score, counts: out.counts, checks: out.checks, meta: { title: out.meta.title, description: out.meta.description, url: out.meta.canonical || res.url, image: out.meta.og[ 'og:image' ], ogTitle: out.meta.og[ 'og:title' ], noindex: out.meta.noindex, schema: out.meta.schema } };
				} )
				.catch( function ( e ) {
					return { error: String( ( e && e.message ) || e ) };
				} );
		}

		function runAll() {
			var acc = {};
			var chain = Promise.resolve();
			pages.forEach( function ( p ) {
				chain = chain.then( function () {
					running[ 1 ]( p.key );
					return checkOne( p ).then( function ( r ) {
						acc[ p.key ] = r;
						results[ 1 ]( Object.assign( {}, acc ) );
					} );
				} );
			} );
			chain.then( function () {
				running[ 1 ]( '' );
				var t = Date.now() / 1000;
				when[ 1 ]( t );
				writeSeo( { t: t, results: acc } );
				toast( __( 'Search check finished.', D ) );
			} );
		}

		var res = results[ 0 ];
		var done = pages.filter( function ( p ) {
			return res[ p.key ] && ! res[ p.key ].error;
		} );
		var avg = done.length
			? Math.round(
					done.reduce( function ( s, p ) {
						return s + res[ p.key ].score;
					}, 0 ) / done.length
			  )
			: null;

		// Same title or description on several pages confuses search engines.
		var dupes = [];
		[ [ 'title', __( 'Same title', D ) ], [ 'description', __( 'Same description', D ) ] ].forEach( function ( f ) {
			var seen = {};
			done.forEach( function ( p ) {
				var v = res[ p.key ].meta[ f[ 0 ] ];
				if ( v ) {
					( seen[ v ] = seen[ v ] || [] ).push( p.label );
				}
			} );
			Object.keys( seen ).forEach( function ( v ) {
				if ( seen[ v ].length > 1 ) {
					dupes.push( { kind: f[ 1 ], value: v, pages: seen[ v ] } );
				}
			} );
		} );

		return el(
			Fragment,
			null,
			el(
				Card,
				{
					id: 'nvaa-seo-site-h',
					title: __( 'How your site looks to search engines', D ),
					subtitle: when[ 0 ] ? sprintf( __( 'Last checked %s', D ), timeAgo( when[ 0 ] ) ) : __( 'Reads your home page, a post, a page and an archive the way Google and social networks do. Nothing leaves your site.', D ),
					actions: el( Button, { variant: 'primary', onClick: runAll, isBusy: !! running[ 0 ], disabled: !! running[ 0 ] || ! seoEngine }, running[ 0 ] ? __( 'Checking…', D ) : when[ 0 ] ? __( 'Check again', D ) : __( 'Check my site', D ) ),
				},
				avg === null && ! running[ 0 ]
					? el( Empty, { icon: 'search', title: __( 'Not checked yet', D ), text: __( 'One click shows titles, descriptions, social cards, structured data and indexing for each kind of page.', D ) } )
					: el(
							'div',
							{ className: 'nvaa-seo-hero' },
							el( ScoreRing, { score: avg, size: 120, caption: __( 'Search', D ) } ),
							el(
								'ul',
								{ className: 'nvaa-seo-pages' },
								pages.map( function ( p ) {
									var r = res[ p.key ];
									var isOpen = openKey[ 0 ] === p.key;
									return el(
										'li',
										{ key: p.key, className: isOpen ? 'is-open' : '' },
										el(
											'button',
											{ type: 'button', className: 'nvaa-seo-page', 'aria-expanded': isOpen, disabled: ! r || !! r.error, onClick: function () { openKey[ 1 ]( isOpen ? '' : p.key ); } },
											el( 'span', { className: 'nvaa-seo-page__name' }, el( 'strong', null, p.label ), el( 'small', null, r && r.meta ? seoClip( r.meta.title, 70 ) : running[ 0 ] === p.key ? __( 'Checking…', D ) : r && r.error ? r.error : '—' ) ),
											r && r.counts ? el( 'span', { className: 'nvaa-pill is-fail', title: SEO_STATUS.fail }, r.counts.fail ) : null,
											r && r.counts ? el( 'span', { className: 'nvaa-pill is-warn', title: SEO_STATUS.warn }, r.counts.warn ) : null,
											r && r.counts ? el( Badge, { score: r.score } ) : running[ 0 ] === p.key ? el( Spinner ) : null
										),
										isOpen && r && r.checks
											? el(
													'div',
													{ className: 'nvaa-seo-page__body' },
													el( 'div', { className: 'nvaa-seo-previews' }, el( SerpPreview, { url: r.meta.url, title: r.meta.title, description: r.meta.description } ), el( SocialPreview, { url: r.meta.url, title: r.meta.ogTitle || r.meta.title, description: r.meta.description, image: r.meta.image } ) ),
													el( CheckList, { checks: r.checks } ),
													config.inspector ? el( 'p', null, el( 'a', { href: inspectUrl( p.url ), target: '_blank', rel: 'noopener noreferrer' }, __( 'Open in the live inspector', D ), el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) ) ) : null
											  )
											: null
									);
								} )
							)
					  )
			),
			dupes.length
				? el(
						Card,
						{ id: 'nvaa-seo-dupes-h', title: __( 'Repeated across pages', D ), subtitle: __( 'Each page should have its own title and description so search engines can tell them apart.', D ) },
						el(
							'ul',
							{ className: 'nvaa-shared' },
							dupes.map( function ( d, i ) {
								return el( 'li', { key: i }, el( 'span', { className: 'nvaa-pill is-warn' }, d.kind ), ' ', el( 'code', null, seoClip( d.value, 90 ) ), el( 'p', { className: 'nvaa-small nvaa-muted' }, d.pages.join( ', ' ) ) );
							} )
						)
				  )
				: null
		);
	}

	/* ---------------- Content editor ---------------- */

	function SeoRow( props ) {
		var r = props.row;
		var open = useState( false );
		var form = useState( { title: r.title, description: r.description, noindex: r.noindex } );
		var busy = useState( false );
		var f = form[ 0 ];
		var dirty = f.title !== r.title || f.description !== r.description || f.noindex !== r.noindex;

		function set( patch ) {
			form[ 1 ]( Object.assign( {}, f, patch ) );
		}
		function save() {
			busy[ 1 ]( true );
			api( '/seo/posts/' + r.id, { method: 'POST', data: f } )
				.then( function ( row ) {
					props.onSaved( row );
					form[ 1 ]( { title: row.title, description: row.description, noindex: row.noindex } );
					toast( sprintf( __( 'Saved “%s”.', D ), row.name ) );
				} )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}

		var shownTitle = f.title || r.titleShown;
		var shownDesc = f.description || r.auto;
		var pills = [
			[ 'title', __( 'Title', D ) ],
			[ 'description', __( 'Description', D ) ],
			[ 'image', __( 'Image', D ) ],
			[ 'indexed', __( 'Indexed', D ) ],
		];
		var id = 'nvaa-seo-row-' + r.id;

		return el(
			'li',
			{ className: 'nvaa-seo-row' + ( open[ 0 ] ? ' is-open' : '' ) },
			el(
				'button',
				{ type: 'button', className: 'nvaa-seo-row__head', 'aria-expanded': open[ 0 ], 'aria-controls': id, onClick: function () { open[ 1 ]( ! open[ 0 ] ); } },
				r.image ? el( 'img', { className: 'nvaa-seo-row__thumb', src: r.image, alt: '' } ) : el( 'span', { className: 'nvaa-seo-row__thumb is-none dashicons dashicons-format-image', 'aria-hidden': 'true' } ),
				el( 'span', { className: 'nvaa-seo-row__name' }, el( 'strong', null, r.name || __( '(no title)', D ) ), el( 'small', null, r.type + ( r.status !== 'publish' ? ' · ' + r.status : '' ) ) ),
				el(
					'span',
					{ className: 'nvaa-seo-row__pills' },
					pills.map( function ( p ) {
						var ok = r.checks[ p[ 0 ] ];
						return el( 'span', { key: p[ 0 ], className: 'nvaa-pill ' + ( ok ? 'is-pass' : 'is-warn' ) }, el( 'span', { 'aria-hidden': 'true' }, ok ? '✓ ' : '! ' ), el( 'span', { className: 'screen-reader-text' }, ( ok ? SEO_STATUS.pass : SEO_STATUS.warn ) + ': ' ), p[ 1 ] );
					} )
				),
				el( Badge, { score: r.score } )
			),
			open[ 0 ]
				? el(
						'div',
						{ className: 'nvaa-seo-row__body', id: id },
						el(
							'div',
							{ className: 'nvaa-seo-row__grid' },
							el(
								'div',
								null,
								el( TextControl, { label: __( 'Search title', D ), value: f.title, placeholder: r.titleShown, onChange: function ( v ) { set( { title: v } ); }, __nextHasNoMarginBottom: true, __next40pxDefaultSize: true } ),
								el( LengthMeter, { value: shownTitle, min: 15, max: 60, auto: ! f.title } ),
								el( TextareaControl, { label: __( 'Meta description', D ), value: f.description, placeholder: r.auto, rows: 3, onChange: function ( v ) { set( { description: v } ); }, __nextHasNoMarginBottom: true } ),
								el( LengthMeter, { value: shownDesc, min: 50, max: 160, auto: ! f.description } ),
								el( ToggleControl, { label: __( 'Hide from search results', D ), checked: f.noindex, onChange: function ( v ) { set( { noindex: v } ); }, __nextHasNoMarginBottom: true } ),
								el(
									'div',
									{ className: 'nvaa-actions' },
									el( Button, { variant: 'primary', onClick: save, isBusy: busy[ 0 ], disabled: busy[ 0 ] || ! dirty }, __( 'Save', D ) ),
									r.auto && ! f.description ? el( Button, { variant: 'tertiary', onClick: function () { set( { description: r.auto } ); } }, __( 'Start from generated text', D ) ) : null,
									el( 'a', { className: 'components-button is-tertiary', href: r.edit }, __( 'Edit post', D ) ),
									el( 'a', { className: 'components-button is-tertiary', href: r.link, target: '_blank', rel: 'noopener noreferrer' }, __( 'View', D ), el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) )
								)
							),
							el( 'div', { className: 'nvaa-seo-previews is-stacked' }, el( SerpPreview, { url: r.link, title: shownTitle, description: shownDesc } ), el( SocialPreview, { url: r.link, title: f.title || r.name, description: shownDesc, image: r.image } ) )
						)
				  )
				: null
		);
	}

	function SeoContent() {
		var filter = useState( 'todo' );
		var search = useState( '' );
		var query = useState( '' );
		var page = useState( 1 );
		var data = useState( null );
		var err = useState( '' );

		useEffect(
			function () {
				var t = setTimeout( function () {
					query[ 1 ]( search[ 0 ] );
					page[ 1 ]( 1 );
				}, 300 );
				return function () {
					clearTimeout( t );
				};
			},
			[ search[ 0 ] ]
		);

		useEffect(
			function () {
				data[ 1 ]( null );
				api( '/seo/posts?filter=' + filter[ 0 ] + '&page=' + page[ 0 ] + '&search=' + encodeURIComponent( query[ 0 ] ) )
					.then( data[ 1 ] )
					.catch( function ( e ) {
						err[ 1 ]( errorText( e ) );
					} );
			},
			[ filter[ 0 ], page[ 0 ], query[ 0 ] ]
		);

		function onSaved( row ) {
			data[ 1 ](
				Object.assign( {}, data[ 0 ], {
					items: data[ 0 ].items.map( function ( x ) {
						return x.id === row.id ? row : x;
					} ),
				} )
			);
		}

		var d = data[ 0 ];
		return el(
			Card,
			{
				id: 'nvaa-seo-content-h',
				title: __( 'Titles and descriptions', D ),
				subtitle: __( 'Write how each page appears in Google and when shared. Open a row to edit it with a live preview.', D ),
			},
			el(
				'div',
				{ className: 'nvaa-toolbar' },
				el( Segmented, {
					label: __( 'Show', D ),
					value: filter[ 0 ],
					onChange: function ( v ) {
						filter[ 1 ]( v );
						page[ 1 ]( 1 );
					},
					options: [
						{ value: 'todo', label: __( 'Needs work', D ) },
						{ value: 'description', label: __( 'Description', D ) },
						{ value: 'title', label: __( 'Title length', D ) },
						{ value: 'image', label: __( 'No image', D ) },
						{ value: 'noindex', label: __( 'Hidden', D ) },
						{ value: 'all', label: __( 'All', D ) },
					],
				} ),
				el( TextControl, { className: 'nvaa-toolbar__search', label: __( 'Search', D ), hideLabelFromVision: true, placeholder: __( 'Search posts and pages…', D ), value: search[ 0 ], onChange: search[ 1 ], __nextHasNoMarginBottom: true, __next40pxDefaultSize: true } )
			),
			err[ 0 ] ? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] ) : null,
			! d
				? el( 'div', { className: 'nvaa-loading-block' }, el( Spinner ) )
				: ! d.items.length
				? el( Empty, { icon: 'yes-alt', title: filter[ 0 ] === 'all' ? __( 'Nothing found', D ) : __( 'Nothing to fix here', D ), text: filter[ 0 ] === 'all' ? '' : __( 'Every page in this view is in good shape.', D ) } )
				: el(
						Fragment,
						null,
						el( 'p', { className: 'nvaa-small nvaa-muted', role: 'status' }, sprintf( _n( '%d page', '%d pages', d.total, D ), d.total ), d.partial ? ' · ' + __( 'only the most recently changed content was checked', D ) : '' ),
						el(
							'ul',
							{ className: 'nvaa-seo-rows' },
							d.items.map( function ( r ) {
								return el( SeoRow, { key: r.id, row: r, onSaved: onSaved } );
							} )
						),
						el( Pager, { page: page[ 0 ], pages: d.pages, onChange: page[ 1 ] } )
				  )
		);
	}

	/* ---------------- Settings ---------------- */

	function MediaField( props ) {
		function pick() {
			if ( ! window.wp || ! window.wp.media ) {
				return;
			}
			var frame = window.wp.media( { title: props.label, library: { type: 'image' }, multiple: false, button: { text: __( 'Use this image', D ) } } );
			frame.on( 'select', function () {
				var a = frame.state().get( 'selection' ).first().toJSON();
				props.onChange( a.url );
			} );
			frame.open();
		}
		return el(
			'div',
			{ className: 'nvaa-media-field' },
			props.value ? el( 'img', { src: props.value, alt: '', className: 'nvaa-media-field__img' + ( props.round ? ' is-round' : '' ) } ) : null,
			el(
				'div',
				{ className: 'nvaa-media-field__ctl' },
				el( TextControl, { label: props.label, hideLabelFromVision: true, type: 'url', value: props.value, placeholder: 'https://', onChange: props.onChange, __nextHasNoMarginBottom: true, __next40pxDefaultSize: true } ),
				el(
					'div',
					{ className: 'nvaa-actions' },
					window.wp && window.wp.media && config.canUpload ? el( Button, { variant: 'secondary', size: 'compact', onClick: pick }, props.value ? __( 'Change image', D ) : __( 'Choose image', D ) ) : null,
					props.value ? el( Button, { variant: 'tertiary', size: 'compact', isDestructive: true, onClick: function () { props.onChange( '' ); } }, __( 'Remove', D ) ) : null
				)
			)
		);
	}

	// The on/off switch lives in the banner and saves by itself, so
	// seo_enabled is left out of this form.
	function SeoSettings() {
		var form = useState( null );
		var saved = useState( '' );
		var busy = useState( false );
		var err = useState( '' );
		var ctx = config.seo || {};

		useEffect( function () {
			api( '/settings' )
				.then( function ( r ) {
					var only = {};
					Object.keys( r.settings ).forEach( function ( k ) {
						if ( k.indexOf( 'seo_' ) === 0 && k !== 'seo_enabled' ) {
							only[ k ] = r.settings[ k ];
						}
					} );
					form[ 1 ]( only );
					saved[ 1 ]( JSON.stringify( only ) );
				} )
				.catch( function ( e ) {
					err[ 1 ]( errorText( e ) );
				} );
		}, [] );

		if ( ! form[ 0 ] ) {
			return err[ 0 ] ? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] ) : el( 'div', { className: 'nvaa-loading-block' }, el( Spinner ) );
		}
		var s = form[ 0 ];
		var dirty = saved[ 0 ] !== JSON.stringify( s );
		function set( patch ) {
			form[ 1 ]( Object.assign( {}, s, patch ) );
		}
		function save() {
			busy[ 1 ]( true );
			api( '/settings', { method: 'POST', data: s } )
				.then( function ( r ) {
					var only = {};
					Object.keys( r.settings ).forEach( function ( k ) {
						if ( k.indexOf( 'seo_' ) === 0 && k !== 'seo_enabled' ) {
							only[ k ] = r.settings[ k ];
						}
					} );
					form[ 1 ]( only );
					saved[ 1 ]( JSON.stringify( only ) );
					toast( __( 'Search & social settings saved.', D ) );
				} )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}

		var homeTitle = s.seo_home_title || ( ctx.siteName + ( ctx.tagline ? ' ' + s.seo_title_sep + ' ' + ctx.tagline : '' ) );
		var homeDesc = s.seo_home_description || ( s.seo_auto_description ? ctx.homeAuto || ctx.tagline : '' );

		return el(
			Fragment,
			null,
			el(
				Card,
				{ id: 'nvaa-seo-gen-h', title: __( 'Search appearance', D ), subtitle: __( 'Titles and descriptions for the whole site.', D ) },
				el( Field, { label: __( 'Title separator', D ), help: __( 'The character between the page name and the site name.', D ) },
					el(
						'div',
						{ className: 'nvaa-sep', role: 'radiogroup', 'aria-label': __( 'Title separator', D ) },
						( ctx.separators || [] ).map( function ( x ) {
							var on = s.seo_title_sep === x;
							return el( 'button', { key: x, type: 'button', role: 'radio', 'aria-checked': on, className: 'nvaa-sep__btn' + ( on ? ' is-on' : '' ), onClick: function () { set( { seo_title_sep: x } ); } }, x );
						} )
					)
				),
				el( Field, { label: __( 'Home page title', D ), help: __( 'Leave empty to use the site title and tagline.', D ) },
					el( TextControl, { label: __( 'Home page title', D ), hideLabelFromVision: true, value: s.seo_home_title, placeholder: homeTitle, onChange: function ( v ) { set( { seo_home_title: v } ); }, __nextHasNoMarginBottom: true, __next40pxDefaultSize: true } ),
					el( LengthMeter, { value: homeTitle, min: 15, max: 60, auto: ! s.seo_home_title } )
				),
				el( Field, { label: __( 'Home page description', D ), help: __( 'What your site offers, in one or two sentences.', D ) },
					el( TextareaControl, { label: __( 'Home page description', D ), hideLabelFromVision: true, rows: 3, value: s.seo_home_description, placeholder: homeDesc, onChange: function ( v ) { set( { seo_home_description: v } ); }, __nextHasNoMarginBottom: true } ),
					el( LengthMeter, { value: homeDesc, min: 50, max: 160, auto: ! s.seo_home_description } )
				),
				el( Field, { label: __( 'Preview', D ) }, el( SerpPreview, { url: config.homeUrl, title: homeTitle, description: homeDesc } ) ),
				el( Field, { label: __( 'Generate missing descriptions', D ), help: __( 'Use the excerpt, or the opening sentences, when a page has no description of its own.', D ) },
					el( ToggleControl, { label: __( 'Generate from the excerpt or content', D ), checked: s.seo_auto_description, onChange: function ( v ) { set( { seo_auto_description: v } ); }, __nextHasNoMarginBottom: true } )
				)
			),
			el(
				Card,
				{ id: 'nvaa-seo-social-h', title: __( 'Social sharing', D ), subtitle: __( 'How links look on Facebook, LinkedIn, WhatsApp, Slack and X.', D ) },
				el( Field, { label: __( 'Open Graph and X cards', D ), help: __( 'Adds og: and twitter: tags with the title, description and featured image.', D ) },
					el( ToggleControl, { label: __( 'Add social tags', D ), checked: s.seo_open_graph, onChange: function ( v ) { set( { seo_open_graph: v } ); }, __nextHasNoMarginBottom: true } )
				),
				el( Field, { label: __( 'Default share image', D ), help: __( 'Used when a page has no featured image. 1200 × 630 pixels works everywhere.', D ) },
					el( MediaField, { label: __( 'Default share image', D ), value: s.seo_default_image, onChange: function ( v ) { set( { seo_default_image: v } ); } } )
				),
				el( Field, { label: __( 'X (Twitter) username', D ) },
					el( TextControl, { label: __( 'X (Twitter) username', D ), hideLabelFromVision: true, value: s.seo_twitter_site, placeholder: '@yoursite', onChange: function ( v ) { set( { seo_twitter_site: v } ); }, __nextHasNoMarginBottom: true, __next40pxDefaultSize: true } )
				),
				el( Field, { label: __( 'Preview', D ) }, el( SocialPreview, { url: config.homeUrl, title: s.seo_home_title || ctx.siteName, description: homeDesc, image: s.seo_default_image } ) )
			),
			el(
				Card,
				{ id: 'nvaa-seo-schema-h', title: __( 'Structured data', D ), subtitle: __( 'Schema.org data that helps search engines show your site name, logo, breadcrumbs and article dates.', D ) },
				el( Field, { label: __( 'Add structured data', D ), help: __( 'WebSite with search box, publisher, WebPage, BlogPosting and BreadcrumbList as JSON-LD.', D ) },
					el( ToggleControl, { label: __( 'Add JSON-LD', D ), checked: s.seo_schema, onChange: function ( v ) { set( { seo_schema: v } ); }, __nextHasNoMarginBottom: true } )
				),
				s.seo_schema
					? el(
							Fragment,
							null,
							el( Field, { label: __( 'This site represents', D ) },
								el( Segmented, { label: __( 'This site represents', D ), value: s.seo_org_type, onChange: function ( v ) { set( { seo_org_type: v } ); }, options: [ { value: 'Organization', label: __( 'An organisation', D ) }, { value: 'Person', label: __( 'A person', D ) } ] } )
							),
							el( Field, { label: s.seo_org_type === 'Person' ? __( 'Name', D ) : __( 'Organisation name', D ) },
								el( TextControl, { label: __( 'Name', D ), hideLabelFromVision: true, value: s.seo_org_name, placeholder: ctx.siteName, onChange: function ( v ) { set( { seo_org_name: v } ); }, __nextHasNoMarginBottom: true, __next40pxDefaultSize: true } )
							),
							el( Field, { label: s.seo_org_type === 'Person' ? __( 'Photo', D ) : __( 'Logo', D ), help: __( 'Empty uses the logo from your theme settings.', D ) },
								el( MediaField, { label: __( 'Logo', D ), value: s.seo_org_logo, round: s.seo_org_type === 'Person', onChange: function ( v ) { set( { seo_org_logo: v } ); } } )
							),
							el( Field, { label: __( 'Social profiles', D ), help: __( 'One address per line: Facebook, Instagram, LinkedIn, YouTube, Wikipedia…', D ) },
								el( TextareaControl, { label: __( 'Social profiles', D ), hideLabelFromVision: true, rows: 4, value: s.seo_same_as, placeholder: 'https://www.linkedin.com/company/…', onChange: function ( v ) { set( { seo_same_as: v } ); }, __nextHasNoMarginBottom: true } )
							)
					  )
					: null
			),
			el(
				Card,
				{ id: 'nvaa-seo-index-h', title: __( 'Indexing', D ), subtitle: __( 'Keep thin pages out of search results so your real content ranks.', D ) },
				! ctx.public
					? el( Notice, { status: 'error', isDismissible: false }, __( 'Your whole site asks search engines not to index it. ', D ), el( 'a', { href: ctx.readingUrl }, __( 'Change it in Settings → Reading', D ) ) )
					: null,
				[
					[ 'seo_noindex_attach', __( 'Hide attachment pages', D ), __( 'The pages WordPress makes for each uploaded file.', D ) ],
					[ 'seo_noindex_date', __( 'Hide date archives', D ), __( 'Lists by year, month and day repeat your posts.', D ) ],
					[ 'seo_noindex_author', __( 'Hide author archives', D ), __( 'Good for single-author sites, where they repeat the blog.', D ) ],
					[ 'seo_noindex_tag', __( 'Hide tag archives', D ), __( 'When tags are many and thin.', D ) ],
					[ 'seo_sitemap_users', __( 'List authors in the sitemap', D ), __( 'Turn off to keep author pages out of wp-sitemap.xml.', D ) ],
				].map( function ( x ) {
					return el( Field, { key: x[ 0 ], label: x[ 1 ], help: x[ 2 ] }, el( ToggleControl, { label: x[ 1 ], checked: !! s[ x[ 0 ] ], onChange: function ( v ) { var p = {}; p[ x[ 0 ] ] = v; set( p ); }, __nextHasNoMarginBottom: true } ) );
				} ),
				el(
					'p',
					{ className: 'nvaa-small' },
					ctx.sitemap ? el( 'a', { href: ctx.sitemap, target: '_blank', rel: 'noopener noreferrer' }, __( 'View sitemap', D ), el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) ) : null,
					ctx.sitemap ? ' · ' : null,
					el( 'a', { href: ctx.robotsTxt, target: '_blank', rel: 'noopener noreferrer' }, __( 'View robots.txt', D ), el( 'span', { className: 'screen-reader-text' }, __( '(opens in a new tab)', D ) ) )
				)
			),
			el(
				Card,
				{ id: 'nvaa-seo-verify-h', title: __( 'Site verification', D ), subtitle: __( 'Paste the code or the whole meta tag from each webmaster tool. It is added to the home page only.', D ) },
				[
					[ 'seo_verify_google', 'Google Search Console' ],
					[ 'seo_verify_bing', 'Bing Webmaster Tools' ],
					[ 'seo_verify_yandex', 'Yandex Webmaster' ],
					[ 'seo_verify_pinterest', 'Pinterest' ],
				].map( function ( x ) {
					return el( Field, { key: x[ 0 ], label: x[ 1 ] }, el( TextControl, { label: x[ 1 ], hideLabelFromVision: true, value: s[ x[ 0 ] ], placeholder: '<meta name="…" content="…">', onChange: function ( v ) { var p = {}; p[ x[ 0 ] ] = v; set( p ); }, __nextHasNoMarginBottom: true, __next40pxDefaultSize: true } ) );
				} )
			),
			el(
				'div',
				{ className: 'nvaa-savebar' + ( dirty ? ' is-dirty' : '' ) },
				el( 'span', { role: 'status' }, dirty ? __( 'You have unsaved changes.', D ) : __( 'All changes saved.', D ) ),
				el( Button, { variant: 'primary', onClick: save, isBusy: busy[ 0 ], disabled: busy[ 0 ] || ! dirty }, __( 'Save changes', D ) )
			)
		);
	}

	/* ---------------- Tab ---------------- */

	function SearchSocial( props ) {
		var ctx = config.seo || {};
		var views = [ { value: 'site', label: __( 'Site check', D ) }, { value: 'content', label: __( 'Titles & descriptions', D ) } ];
		if ( config.canManage ) {
			views.push( { value: 'settings', label: __( 'Settings', D ) } );
		}
		var view = views.some( function ( v ) {
			return v.value === props.arg;
		} )
			? props.arg
			: 'site';
		var enabled = useState( !! ctx.active );
		var busy = useState( false );

		function switchOn( v ) {
			busy[ 1 ]( true );
			api( '/settings', { method: 'POST', data: { seo_enabled: v } } )
				.then( function ( r ) {
					enabled[ 1 ]( !! r.settings.seo_enabled && ! ctx.conflict );
					ctx.active = !! r.settings.seo_enabled && ! ctx.conflict;
					toast( v ? __( 'Search & social output is on. Your pages now carry descriptions, social cards and structured data.', D ) : __( 'Search & social output is off.', D ) );
				} )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}

		var banner = ctx.conflict
			? el(
					'div',
					{ className: 'nvaa-seo-banner is-info' },
					el( 'span', { className: 'dashicons dashicons-info-outline', 'aria-hidden': 'true' } ),
					el( 'div', null, el( 'strong', null, sprintf( __( '%s is handling your search output', D ), ctx.conflict ) ), el( 'p', null, __( 'To avoid printing tags twice, Access Audit only checks pages and leaves the output to it. Everything on this screen still works as a second opinion.', D ) ) )
			  )
			: el(
					'div',
					{ className: 'nvaa-seo-banner' + ( enabled[ 0 ] ? ' is-on' : '' ) },
					el( 'span', { className: 'dashicons dashicons-' + ( enabled[ 0 ] ? 'yes-alt' : 'megaphone' ), 'aria-hidden': 'true' } ),
					el(
						'div',
						null,
						el( 'strong', null, enabled[ 0 ] ? __( 'Search & social output is on', D ) : __( 'Make every page look great in search and when shared', D ) ),
						el( 'p', null, enabled[ 0 ] ? __( 'Descriptions, Open Graph, X cards, structured data and robots rules are added to your pages.', D ) : __( 'One switch adds meta descriptions, social cards, structured data and sensible indexing rules. No setup needed; fine-tune later.', D ) )
					),
					config.canManage ? el( ToggleControl, { label: enabled[ 0 ] ? __( 'On', D ) : __( 'Off', D ), checked: enabled[ 0 ], disabled: busy[ 0 ], onChange: switchOn, __nextHasNoMarginBottom: true } ) : null
			  );

		return el(
			'div',
			{ className: 'nvaa-seo' },
			banner,
			el(
				'div',
				{ className: 'nvaa-toolbar' },
				el( Segmented, { label: __( 'View', D ), value: view, options: views, onChange: function ( v ) { props.go( 'seo', v ); } } )
			),
			! seoEngine && view === 'site' ? el( Notice, { status: 'warning', isDismissible: false }, __( 'The search check script did not load.', D ) ) : null,
			view === 'content' ? el( SeoContent ) : view === 'settings' ? el( SeoSettings ) : el( SeoSiteCheck )
		);
	}

	/* ================================================================ */
	/* App shell                                                         */
	/* ================================================================ */

	function ExportMenu() {
		var open = useState( false );
		var busy = useState( false );
		var ref = useRef( null );
		useEffect(
			function () {
				if ( ! open[ 0 ] ) {
					return;
				}
				function close( e ) {
					if ( ref.current && ! ref.current.contains( e.target ) ) {
						open[ 1 ]( false );
					}
				}
				function esc( e ) {
					if ( e.key === 'Escape' ) {
						open[ 1 ]( false );
					}
				}
				document.addEventListener( 'mousedown', close );
				document.addEventListener( 'keydown', esc );
				return function () {
					document.removeEventListener( 'mousedown', close );
					document.removeEventListener( 'keydown', esc );
				};
			},
			[ open[ 0 ] ]
		);
		function get( format ) {
			open[ 1 ]( false );
			busy[ 1 ]( true );
			api( '/export?format=' + format )
				.then( download )
				.catch( function ( e ) {
					toast( errorText( e ), 'error' );
				} )
				.finally( function () {
					busy[ 1 ]( false );
				} );
		}
		return el(
			'div',
			{ className: 'nvaa-menu', ref: ref },
			el( Button, { variant: 'secondary', icon: 'download', isBusy: busy[ 0 ], 'aria-expanded': open[ 0 ], 'aria-haspopup': 'true', onClick: function () { open[ 1 ]( ! open[ 0 ] ); } }, __( 'Export', D ) ),
			open[ 0 ]
				? el(
						'div',
						{ className: 'nvaa-menu__pop', role: 'menu' },
						el( 'button', { type: 'button', role: 'menuitem', onClick: function () { get( 'csv' ); } }, el( 'strong', null, __( 'CSV spreadsheet', D ) ), el( 'span', null, __( 'Every issue, one per row', D ) ) ),
						el( 'button', { type: 'button', role: 'menuitem', onClick: function () { get( 'json' ); } }, el( 'strong', null, __( 'JSON', D ) ), el( 'span', null, __( 'Summary and issues, for tools', D ) ) ),
						el( 'button', { type: 'button', role: 'menuitem', onClick: function () { open[ 1 ]( false ); window.print(); } }, el( 'strong', null, __( 'Print / PDF', D ) ), el( 'span', null, __( 'This screen, print-friendly', D ) ) )
				  )
				: null
		);
	}

	function App() {
		var routeState = useRoute();
		var route = routeState[ 0 ];
		var go = routeState[ 1 ];
		var summary = useState( null );
		var err = useState( '' );
		var filters = useState( { rule: '', severity: '', post_type: '', search: '', show: 'issues', orderby: 'score', order: 'asc' } );

		var reload = useCallback( function () {
			return api( '/summary' )
				.then( summary[ 1 ] )
				.catch( function ( e ) {
					err[ 1 ]( errorText( e ) );
				} );
		}, [] );
		useEffect( function () {
			reload();
		}, [ reload ] );

		var scanState = useScan( reload );
		var palette = useState( false );

		useEffect( function () {
			if ( ! config.commandPalette ) {
				return;
			}
			function onKey( e ) {
				if ( ( e.metaKey || e.ctrlKey ) && ! e.altKey && ( e.key === 'k' || e.key === 'K' ) ) {
					if ( coreOwnsShortcut() ) {
						// Make room for the WordPress palette.
						palette[ 1 ]( false );
						return;
					}
					e.preventDefault();
					palette[ 1 ]( function ( v ) {
						return ! v;
					} );
				}
			}
			document.addEventListener( 'keydown', onKey );
			return function () {
				document.removeEventListener( 'keydown', onKey );
			};
		}, [] );

		function setFilters( patch ) {
			filters[ 1 ]( function ( f ) {
				return Object.assign( {}, f, patch );
			} );
		}

		var tabs = [
			{ name: 'overview', title: __( 'Overview', D ), icon: 'dashboard' },
			{ name: 'issues', title: __( 'Problems by page', D ), icon: 'list-view' },
		];
		if ( config.canUpload ) {
			tabs.push( { name: 'images', title: __( 'Image alt text', D ), icon: 'format-image' } );
		}
		tabs.push( { name: 'templates', title: __( 'Theme scan', D ), icon: 'admin-appearance' } );
		tabs.push( { name: 'seo', title: __( 'Search & social', D ), icon: 'search' } );
		tabs.push( { name: 'contrast', title: __( 'Contrast', D ), icon: 'art' } );
		tabs.push( { name: 'rules', title: __( 'Rules', D ), icon: 'book-alt' } );
		if ( config.canPages ) {
			tabs.push( { name: 'statement', title: __( 'Statement', D ), icon: 'media-document' } );
		}
		if ( config.canManage ) {
			tabs.push( { name: 'settings', title: __( 'Settings', D ), icon: 'admin-settings' } );
		}
		var tab = tabs.some( function ( t ) {
			return t.name === route.tab;
		} )
			? route.tab
			: 'overview';

		useEffect(
			function () {
				var t = tabs.filter( function ( x ) {
					return x.name === tab;
				} )[ 0 ];
				document.title = ( t ? t.title + ' ‹ ' : '' ) + __( 'Access Audit', D ) + ' ‹ ' + ( config.siteName || '' );
			},
			[ tab ]
		);

		var s = summary[ 0 ];
		var errorsBadge = s && s.counts ? s.counts.error : 0;

		function commands() {
			var G_NAV = __( 'Go to', D );
			var G_ACT = __( 'Actions', D );
			var list = tabs.map( function ( t ) {
				return { id: 'tab-' + t.name, group: G_NAV, label: t.title, icon: t.icon, run: function () { go( t.name ); } };
			} );
			if ( config.canManage ) {
				SETTINGS_SECTIONS.forEach( function ( sec ) {
					list.push( { id: 'set-' + sec.name, group: G_NAV, label: __( 'Settings', D ) + ' › ' + sec.title, icon: sec.icon, keywords: 'settings options', run: function () { go( 'settings', sec.name ); } } );
				} );
			}
			list.push( { id: 'scan', group: G_ACT, label: __( 'Scan all content now', D ), icon: 'update', keywords: 'rescan run start', run: function () { go( 'overview' ); scanState[ 1 ](); } } );
			list.push( { id: 'seo-check', group: G_ACT, label: __( 'Check search & social appearance', D ), icon: 'search', keywords: 'seo google meta description open graph schema', run: function () { go( 'seo', 'site' ); } } );
			list.push( { id: 'seo-content', group: G_ACT, label: __( 'Edit titles and descriptions', D ), icon: 'edit', keywords: 'seo meta description title snippet', run: function () { go( 'seo', 'content' ); } } );
			if ( config.canManage ) {
				list.push( { id: 'seo-settings', group: G_NAV, label: __( 'Search & social', D ) + ' › ' + __( 'Settings', D ), icon: 'search', keywords: 'seo open graph schema verification noindex sitemap', run: function () { go( 'seo', 'settings' ); } } );
			}
			list.push( { id: 'tpl', group: G_ACT, label: __( 'Scan theme templates', D ), icon: 'admin-appearance', keywords: 'theme header footer', run: function () { go( 'templates' ); } } );
			if ( config.inspector ) {
				list.push( { id: 'inspect', group: G_ACT, label: __( 'Inspect the home page live', D ), icon: 'visibility', keywords: 'inspector simulator vision keyboard', run: function () { window.open( inspectUrl( config.homeUrl ), '_blank', 'noopener' ); } } );
			}
			[ [ 'csv', __( 'Export issues as CSV', D ) ], [ 'json', __( 'Export report as JSON', D ) ] ].forEach( function ( x ) {
				list.push( {
					id: 'exp-' + x[ 0 ],
					group: G_ACT,
					label: x[ 1 ],
					icon: 'download',
					keywords: 'download export',
					run: function () {
						api( '/export?format=' + x[ 0 ] ).then( download ).catch( function ( e ) { toast( errorText( e ), 'error' ); } );
					},
				} );
			} );
			list.push( { id: 'print', group: G_ACT, label: __( 'Print or save as PDF', D ), icon: 'printer', run: function () { window.print(); } } );
			SEVERITIES.forEach( function ( sev ) {
				list.push( { id: 'f-' + sev, group: __( 'Filter', D ), label: sprintf( __( 'Pages with %s', D ), SEV_PLURAL[ sev ].toLowerCase() ), icon: 'filter', run: function () { setFilters( { severity: sev, rule: '', search: '', show: 'issues' } ); go( 'issues' ); } } );
			} );
			return list;
		}

		var content;
		if ( ! s ) {
			content = err[ 0 ] ? el( Notice, { status: 'error', isDismissible: false }, err[ 0 ] ) : el( 'div', { className: 'nvaa-loading-block' }, el( Spinner ) );
		} else if ( tab === 'overview' ) {
			content = el( Overview, { summary: s, go: go, scan: scanState[ 0 ], startScan: scanState[ 1 ], stopScan: scanState[ 2 ], setFilters: setFilters } );
		} else if ( tab === 'issues' ) {
			content = el( Issues, { summary: s, filters: filters[ 0 ], setFilters: setFilters, reload: reload, arg: route.arg } );
		} else if ( tab === 'images' ) {
			content = el( Images );
		} else if ( tab === 'contrast' ) {
			content = el( ContrastTool );
		} else if ( tab === 'templates' ) {
			content = el( Templates );
		} else if ( tab === 'seo' ) {
			content = el( SearchSocial, { arg: route.arg, go: go } );
		} else if ( tab === 'rules' ) {
			content = el( RuleLibrary, { summary: s, arg: route.arg, setFilters: setFilters, onSaved: reload } );
		} else if ( tab === 'statement' ) {
			content = el( Statement );
		} else {
			content = el( Settings, { arg: route.arg, onSaved: reload } );
		}

		return el(
			'div',
			{ className: 'nvaa-app' },
			el(
				'header',
				{ className: 'nvaa-header' },
				el(
					'div',
					{ className: 'nvaa-brand' },
					el( 'span', { className: 'nvaa-brand__mark dashicons dashicons-universal-access-alt', 'aria-hidden': 'true' } ),
					el( 'div', null, el( 'p', { className: 'nvaa-brand__name' }, __( 'Access Audit', D ) ), el( 'p', { className: 'nvaa-brand__ver' }, 'v' + config.version + ' · WCAG 2.2' ) )
				),
				el(
					'div',
					{ className: 'nvaa-header__actions' },
					s && s.score !== null && tab !== 'overview' ? el( 'span', { className: 'nvaa-header__score' }, __( 'Site score', D ), ' ', el( Badge, { score: s.score } ) ) : null,
					config.commandPalette ? el( Button, { variant: 'tertiary', className: 'nvaa-cmdk-btn', onClick: function () { palette[ 1 ]( true ); }, 'aria-keyshortcuts': coreOwnsShortcut() ? undefined : IS_MAC ? 'Meta+K' : 'Control+K' }, el( 'span', { className: 'dashicons dashicons-search', 'aria-hidden': 'true' } ), __( 'Search', D ), coreOwnsShortcut() ? null : el( 'kbd', null, IS_MAC ? '⌘K' : 'Ctrl K' ) ) : null,
					s && s.scanned ? el( ExportMenu ) : null,
					el( 'a', { className: 'components-button is-tertiary', href: '#/rules' }, __( 'Guide', D ) )
				)
			),
			el(
				'nav',
				{ className: 'nvaa-tabs', 'aria-label': __( 'Access Audit sections', D ) },
				tabs.map( function ( t ) {
					var on = t.name === tab;
					return el(
						'a',
						{ key: t.name, href: '#/' + t.name, className: 'nvaa-tab' + ( on ? ' is-active' : '' ), 'aria-current': on ? 'page' : undefined },
						el( 'span', { className: 'dashicons dashicons-' + t.icon, 'aria-hidden': 'true' } ),
						t.title,
						t.name === 'issues' && errorsBadge ? el( 'span', { className: 'nvaa-tab__count', title: sprintf( __( '%d errors', D ), errorsBadge ) }, errorsBadge > 999 ? '999+' : errorsBadge ) : null
					);
				} )
			),
			el( 'main', { className: 'nvaa-main', id: 'nvaa-main', tabIndex: -1 }, content ),
			palette[ 0 ] ? el( CommandPalette, { commands: commands(), go: go, onClose: function () { palette[ 1 ]( false ); } } ) : null,
			el( Toasts )
		);
	}

	function mount() {
		var root = document.getElementById( 'nvaa-app' );
		if ( ! root ) {
			return;
		}
		if ( wp.element.createRoot ) {
			wp.element.createRoot( root ).render( el( App ) );
		} else {
			wp.element.render( el( App ), root );
		}
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', mount );
	} else {
		mount();
	}
} )( window.wp, window.nvaaAdmin );
