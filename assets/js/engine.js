/**
 * Neatve Access Audit – page check engine.
 *
 * Runs whole-page checks on a Document. Used by the on-page inspector (a
 * live document, so computed styles and layout are available) and by the
 * template scan in the admin (a parsed document, structure only).
 *
 * window.nvaaEngine.run( doc, { live: true } ) returns
 * { issues: [], headings: [], landmarks: [], counts: {}, score: 0..100 }.
 *
 * @package NeatveAccessAudit
 */
( function ( global ) {
	'use strict';

	var i18n = global.wp && global.wp.i18n;
	var D = 'neatve-access-audit';
	function __( s ) {
		return i18n ? i18n.__( s, D ) : s;
	}

	var WEIGHTS = { error: 10, warning: 3, notice: 1 };

	/* ---------------------------------------------------------------- */
	/* Rules                                                             */
	/* ---------------------------------------------------------------- */

	var RULES = {
		'page-lang': { severity: 'error', wcag: '3.1.1', level: 'A', title: __( 'Page language is not set' ), help: __( 'Add a lang attribute to the html element (WordPress does this through language_attributes() in the theme header) so screen readers pronounce words correctly.' ) },
		'page-title': { severity: 'error', wcag: '2.4.2', level: 'A', title: __( 'Page has no title' ), help: __( 'Each page needs a title element that says what the page is about. Add theme support for title-tag.' ) },
		'viewport-zoom': { severity: 'error', wcag: '1.4.4', level: 'AA', title: __( 'Zooming is disabled' ), help: __( 'Remove user-scalable=no and maximum-scale from the viewport meta tag so people can enlarge the page. The "Allow zoom" fix can do it for you.' ) },
		'skip-link': { severity: 'warning', wcag: '2.4.1', level: 'A', title: __( 'No skip link to the main content' ), help: __( 'Keyboard users have to tab through the whole header on every page. Add a "Skip to content" link as the first focusable element, or turn on the skip link fix.' ) },
		'landmark-main': { severity: 'warning', wcag: '1.3.1', level: 'A', title: __( 'No main landmark' ), help: __( 'Wrap the main content in a <main> element so assistive technology can jump straight to it.' ) },
		'landmark-nav-name': { severity: 'notice', wcag: '1.3.1', level: 'A', title: __( 'Several navigation areas share no name' ), help: __( 'When a page has more than one <nav>, give each an aria-label such as "Main" or "Footer" so they can be told apart.' ) },
		'h1-missing': { severity: 'warning', wcag: '1.3.1', level: 'A', title: __( 'Page has no level 1 heading' ), help: __( 'Each page should start its content with one h1 that names the page.' ) },
		'h1-multiple': { severity: 'notice', wcag: '1.3.1', level: 'A', title: __( 'Page has more than one level 1 heading' ), help: __( 'Usually only the page title should be an h1. Turn the others into h2.' ) },
		'heading-skip': { severity: 'warning', wcag: '1.3.1', level: 'A', title: __( 'Heading level is skipped' ), help: __( 'Go down one level at a time (h2 then h3) so the outline makes sense.' ) },
		'heading-empty': { severity: 'error', wcag: '2.4.6', level: 'AA', title: __( 'Heading is empty' ), help: __( 'Remove the empty heading or give it text.' ) },
		'img-alt-missing': { severity: 'error', wcag: '1.1.1', level: 'A', title: __( 'Image has no alt attribute' ), help: __( 'Describe the image, or use alt="" when it is decorative.' ) },
		'img-alt-filename': { severity: 'warning', wcag: '1.1.1', level: 'A', title: __( 'Alt text looks like a file name' ), help: __( 'Replace it with a short description of the image.' ) },
		'link-empty': { severity: 'error', wcag: '2.4.4', level: 'A', title: __( 'Link has no accessible name' ), help: __( 'Add text, alt text on the linked image, or an aria-label.' ) },
		'link-vague': { severity: 'warning', wcag: '2.4.4', level: 'A', title: __( 'Link text does not describe the destination' ), help: __( 'Replace "read more" or "click here" with words that say where the link goes.' ) },
		'link-new-window': { severity: 'notice', wcag: '3.2.5', level: 'AAA', title: __( 'Link opens a new tab without saying so' ), help: __( 'Add "(opens in a new tab)" to the link, or turn on the new tab fix.' ) },
		'button-empty': { severity: 'error', wcag: '4.1.2', level: 'A', title: __( 'Button has no accessible name' ), help: __( 'Add text or an aria-label to the button. Icon buttons need a label too.' ) },
		'form-label': { severity: 'error', wcag: '3.3.2', level: 'A', title: __( 'Form field has no label' ), help: __( 'Connect a <label> to the field, or add aria-label. A placeholder is not a label.' ) },
		'iframe-title': { severity: 'error', wcag: '4.1.2', level: 'A', title: __( 'Embedded frame has no title' ), help: __( 'Add a title attribute that says what the frame contains.' ) },
		'id-duplicate': { severity: 'warning', wcag: '4.1.2', level: 'A', title: __( 'The same id is used more than once' ), help: __( 'Labels and ARIA references point at the first match only. Make each id unique.' ) },
		'tabindex-positive': { severity: 'warning', wcag: '2.4.3', level: 'A', title: __( 'Positive tabindex changes the tab order' ), help: __( 'Use tabindex="0" or move the element in the HTML instead.' ) },
		'aria-hidden-focusable': { severity: 'error', wcag: '4.1.2', level: 'A', title: __( 'Hidden element can still receive focus' ), help: __( 'Keyboard focus lands on something screen readers cannot see. Remove aria-hidden or make the content unfocusable.' ) },
		'media-autoplay': { severity: 'warning', wcag: '1.4.2', level: 'A', title: __( 'Media plays automatically' ), help: __( 'Remove autoplay, or mute the media and show controls.' ) },
		'video-captions': { severity: 'notice', wcag: '1.2.2', level: 'A', title: __( 'Video has no captions track' ), help: __( 'Add a captions track so deaf and hard of hearing visitors can follow.' ) },
		'contrast-low': { severity: 'error', wcag: '1.4.3', level: 'AA', live: true, title: __( 'Text contrast is too low' ), help: __( 'Make the text darker or the background lighter until the ratio is at least 4.5:1 (3:1 for large text).' ) },
		'target-size': { severity: 'notice', wcag: '2.5.8', level: 'AA', live: true, title: __( 'Click target is smaller than 24 by 24 pixels' ), help: __( 'Small buttons are hard to hit with a finger or a shaky hand. Make the target at least 24×24 CSS pixels or leave space around it.' ) },
		'focus-hidden': { severity: 'warning', wcag: '2.4.7', level: 'AA', live: true, title: __( 'Focus outline is removed' ), help: __( 'The element sets outline: none on focus and shows no other change. Keyboard users cannot see where they are. Turn on the focus ring fix or add a :focus-visible style.' ) },
	};

	var SLUGS = { '1.1.1': 'non-text-content', '1.2.2': 'captions-prerecorded', '1.3.1': 'info-and-relationships', '1.4.2': 'audio-control', '1.4.3': 'contrast-minimum', '1.4.4': 'resize-text', '2.4.1': 'bypass-blocks', '2.4.2': 'page-titled', '2.4.3': 'focus-order', '2.4.4': 'link-purpose-in-context', '2.4.6': 'headings-and-labels', '2.4.7': 'focus-visible', '2.5.8': 'target-size-minimum', '3.1.1': 'language-of-page', '3.2.5': 'change-on-request', '3.3.2': 'labels-or-instructions', '4.1.2': 'name-role-value' };

	function understanding( wcag ) {
		return 'https://www.w3.org/WAI/WCAG22/Understanding/' + ( SLUGS[ wcag ] || '' );
	}

	var VAGUE = [ 'click here', 'here', 'read more', 'more', 'learn more', 'more info', 'link', 'this', 'continue', 'continue reading', 'details', 'go', 'buraya tıklayın', 'tıklayın', 'devamı', 'devamını oku', 'daha fazla', 'hier klicken', 'mehr', 'weiterlesen', 'haga clic aquí', 'leer más', 'más', 'cliquez ici', 'en savoir plus', 'lire la suite' ];

	var FOCUSABLE = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, iframe, summary, [tabindex], [contenteditable="true"], audio[controls], video[controls]';

	/* ---------------------------------------------------------------- */
	/* Helpers                                                           */
	/* ---------------------------------------------------------------- */

	function text( n ) {
		return ( n && n.textContent ? n.textContent : '' ).replace( /\s+/g, ' ' ).trim();
	}

	function byIdText( doc, ids ) {
		return ( ids || '' )
			.split( /\s+/ )
			.map( function ( id ) {
				var t = id ? doc.getElementById( id ) : null;
				return t ? text( t ) : '';
			} )
			.join( ' ' )
			.trim();
	}

	// A simplified accessible name: aria-labelledby, aria-label, content
	// with image alt text, then title.
	function accName( doc, n ) {
		var lb = n.getAttribute( 'aria-labelledby' );
		if ( lb ) {
			var v = byIdText( doc, lb );
			if ( v ) {
				return v;
			}
		}
		var al = ( n.getAttribute( 'aria-label' ) || '' ).trim();
		if ( al ) {
			return al;
		}
		var out = '';
		( function walk( node ) {
			for ( var c = node.firstChild; c; c = c.nextSibling ) {
				if ( c.nodeType === 3 ) {
					out += ' ' + c.nodeValue;
				} else if ( c.nodeType === 1 ) {
					if ( c.getAttribute( 'aria-hidden' ) === 'true' ) {
						continue;
					}
					var tag = c.tagName.toLowerCase();
					if ( tag === 'img' || ( tag === 'input' && c.getAttribute( 'type' ) === 'image' ) ) {
						out += ' ' + ( c.getAttribute( 'alt' ) || '' );
					} else if ( tag === 'svg' ) {
						var t = c.querySelector( 'title' );
						out += ' ' + ( c.getAttribute( 'aria-label' ) || ( t ? text( t ) : '' ) );
					} else if ( c.getAttribute( 'aria-label' ) ) {
						out += ' ' + c.getAttribute( 'aria-label' );
					} else {
						walk( c );
					}
				}
			}
		} )( n );
		out = out.replace( /\s+/g, ' ' ).trim();
		return out || ( n.getAttribute( 'title' ) || '' ).trim();
	}

	function snippet( n ) {
		var h = n.outerHTML || '';
		var open = h.indexOf( '>' );
		var s = open > -1 && open < 220 ? h.slice( 0, open + 1 ) : h.slice( 0, 220 );
		var inner = text( n );
		if ( inner && open > -1 ) {
			s += inner.length > 60 ? inner.slice( 0, 60 ) + '…' : inner;
		}
		return s;
	}

	function cssPath( n ) {
		var parts = [];
		while ( n && n.nodeType === 1 && parts.length < 6 ) {
			var tag = n.tagName.toLowerCase();
			if ( n.id && /^[A-Za-z][\w-]*$/.test( n.id ) ) {
				parts.unshift( tag + '#' + n.id );
				break;
			}
			var p = n.parentElement;
			if ( p ) {
				var same = Array.prototype.filter.call( p.children, function ( c ) {
					return c.tagName === n.tagName;
				} );
				if ( same.length > 1 ) {
					tag += ':nth-of-type(' + ( same.indexOf( n ) + 1 ) + ')';
				}
			}
			parts.unshift( tag );
			n = p;
		}
		return parts.join( ' > ' );
	}

	function isFileName( alt ) {
		return /\.(jpe?g|png|gif|webp|avif|svg|bmp|tiff?)$/i.test( alt ) || /^(img|image|dsc|dscn|pxl|photo|screenshot)[-_ ]?\d+/i.test( alt ) || /^[a-z0-9]+([-_][a-z0-9]+){2,}$/i.test( alt );
	}

	/* ---------------------------------------------------------------- */
	/* Colour                                                            */
	/* ---------------------------------------------------------------- */

	function parseColor( s ) {
		var m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec( s || '' );
		if ( ! m ) {
			return null;
		}
		var a = m[ 4 ] === undefined ? 1 : m[ 4 ].indexOf( '%' ) > -1 ? parseFloat( m[ 4 ] ) / 100 : parseFloat( m[ 4 ] );
		return [ +m[ 1 ], +m[ 2 ], +m[ 3 ], a ];
	}

	function blend( top, bottom ) {
		var a = top[ 3 ];
		return [ top[ 0 ] * a + bottom[ 0 ] * ( 1 - a ), top[ 1 ] * a + bottom[ 1 ] * ( 1 - a ), top[ 2 ] * a + bottom[ 2 ] * ( 1 - a ), 1 ];
	}

	function lum( c ) {
		var v = c.slice( 0, 3 ).map( function ( x ) {
			x /= 255;
			return x <= 0.04045 ? x / 12.92 : Math.pow( ( x + 0.055 ) / 1.055, 2.4 );
		} );
		return 0.2126 * v[ 0 ] + 0.7152 * v[ 1 ] + 0.0722 * v[ 2 ];
	}

	function ratio( a, b ) {
		var x = lum( a );
		var y = lum( b );
		return ( Math.max( x, y ) + 0.05 ) / ( Math.min( x, y ) + 0.05 );
	}

	function hex( c ) {
		return (
			'#' +
			c
				.slice( 0, 3 )
				.map( function ( x ) {
					return ( '0' + Math.round( x ).toString( 16 ) ).slice( -2 );
				} )
				.join( '' )
		);
	}

	// Walk up and blend background colours. Returns null when an image or
	// gradient sits behind the text, because we cannot know the colour.
	function backgroundOf( win, n ) {
		var layers = [];
		for ( var e = n; e && e.nodeType === 1; e = e.parentElement ) {
			var cs = win.getComputedStyle( e );
			if ( cs.backgroundImage && cs.backgroundImage !== 'none' ) {
				return null;
			}
			var c = parseColor( cs.backgroundColor );
			if ( c && c[ 3 ] > 0 ) {
				layers.push( c );
				if ( c[ 3 ] >= 1 ) {
					break;
				}
			}
		}
		var bg = [ 255, 255, 255, 1 ];
		for ( var i = layers.length - 1; i >= 0; i-- ) {
			bg = blend( layers[ i ], bg );
		}
		return bg;
	}

	/* ---------------------------------------------------------------- */
	/* Run                                                               */
	/* ---------------------------------------------------------------- */

	function run( doc, opts ) {
		opts = opts || {};
		var live = !! opts.live && doc.defaultView && typeof doc.defaultView.getComputedStyle === 'function';
		var win = live ? doc.defaultView : null;
		var skip = opts.skip || [ '#wpadminbar', '#nvaa-inspector-host', '#nvaa-sim-svg', '.nvaa-skip-link' ];
		var disabled = opts.disabled || [];
		var extraVague = ( opts.vague || [] ).map( function ( v ) {
			return v.toLowerCase();
		} );
		var vague = VAGUE.concat( extraVague );
		var issues = [];

		function excluded( n ) {
			for ( var i = 0; i < skip.length; i++ ) {
				if ( n.closest && n.closest( skip[ i ] ) ) {
					return true;
				}
			}
			return false;
		}

		function visible( n ) {
			if ( ! live ) {
				return ! n.closest( '[hidden], template, noscript' );
			}
			if ( ! n.getClientRects().length ) {
				return false;
			}
			var cs = win.getComputedStyle( n );
			return cs.visibility !== 'hidden' && cs.display !== 'none';
		}

		function add( rule, n, detail, extra ) {
			if ( disabled.indexOf( rule ) > -1 || ! RULES[ rule ] ) {
				return;
			}
			if ( n && rule !== 'id-duplicate' ) {
				// One issue per element and rule.
				var key = rule;
				n.__nvaaSeen = n.__nvaaSeen || {};
				if ( n.__nvaaSeen[ key ] ) {
					return;
				}
				n.__nvaaSeen[ key ] = 1;
			}
			var r = RULES[ rule ];
			issues.push(
				Object.assign(
					{
						rule: rule,
						severity: r.severity,
						wcag: r.wcag,
						level: r.level,
						title: r.title,
						help: r.help,
						detail: detail || '',
						el: live ? n : null,
						selector: n ? cssPath( n ) : '',
						snippet: n ? snippet( n ) : '',
					},
					extra || {}
				)
			);
		}

		function all( sel ) {
			return Array.prototype.filter.call( doc.querySelectorAll( sel ), function ( n ) {
				return ! excluded( n );
			} );
		}

		var html = doc.documentElement;
		var body = doc.body || html;

		// Document level.
		if ( ! ( html.getAttribute( 'lang' ) || html.getAttribute( 'xml:lang' ) || '' ).trim() ) {
			add( 'page-lang', html );
		}
		var titleEl = doc.querySelector( 'title' );
		if ( ! titleEl || ! text( titleEl ) ) {
			add( 'page-title', titleEl || html );
		}
		var vp = doc.querySelector( 'meta[name="viewport"]' );
		if ( vp ) {
			var content = ( vp.getAttribute( 'content' ) || '' ).toLowerCase().replace( /\s/g, '' );
			var max = /maximum-scale=([\d.]+)/.exec( content );
			if ( /user-scalable=(no|0)/.test( content ) || ( max && parseFloat( max[ 1 ] ) < 2 ) ) {
				add( 'viewport-zoom', vp, vp.getAttribute( 'content' ) );
			}
		}

		// Landmarks.
		var mains = all( 'main, [role="main"]' );
		if ( ! mains.length ) {
			add( 'landmark-main', body );
		}
		var navs = all( 'nav, [role="navigation"]' );
		if ( navs.length > 1 ) {
			var unnamed = navs.filter( function ( n ) {
				return ! n.getAttribute( 'aria-label' ) && ! n.getAttribute( 'aria-labelledby' );
			} );
			if ( unnamed.length > 1 ) {
				add( 'landmark-nav-name', unnamed[ 1 ], String( unnamed.length ) );
			}
		}

		// Skip link: one of the first three focusable elements must point
		// at an id on the page.
		var focusables = all( FOCUSABLE ).filter( function ( n ) {
			return n.getAttribute( 'tabindex' ) !== '-1' && ! n.disabled;
		} );
		var hasSkip = focusables.slice( 0, 3 ).some( function ( n ) {
			var href = n.getAttribute( 'href' ) || '';
			return href.charAt( 0 ) === '#' && href.length > 1 && !! doc.getElementById( decodeURIComponent( href.slice( 1 ) ) );
		} );
		if ( ! hasSkip && doc.querySelector( '.nvaa-skip-link' ) ) {
			hasSkip = true;
		}
		if ( ! hasSkip && focusables.length > 5 ) {
			add( 'skip-link', focusables[ 0 ] || body );
		}

		// Headings.
		var headings = [];
		var prev = 0;
		var h1s = 0;
		all( 'h1, h2, h3, h4, h5, h6, [role="heading"]' ).forEach( function ( h ) {
			if ( ! visible( h ) && live ) {
				return;
			}
			var level = /^h\d$/i.test( h.tagName ) ? parseInt( h.tagName.slice( 1 ), 10 ) : parseInt( h.getAttribute( 'aria-level' ) || '2', 10 );
			var t = accName( doc, h );
			var item = { level: level, text: t, el: live ? h : null, problem: '' };
			if ( ! t ) {
				add( 'heading-empty', h );
				item.problem = 'empty';
			}
			if ( level === 1 ) {
				h1s++;
			}
			if ( prev && level > prev + 1 ) {
				add( 'heading-skip', h, 'h' + prev + ' → h' + level );
				item.problem = item.problem || 'skip';
			}
			prev = level;
			headings.push( item );
		} );
		if ( ! h1s ) {
			add( 'h1-missing', body );
		} else if ( h1s > 1 ) {
			var second = all( 'h1' )[ 1 ];
			add( 'h1-multiple', second || body, String( h1s ) );
		}

		// Images.
		all( 'img' ).forEach( function ( img ) {
			if ( img.getAttribute( 'role' ) === 'presentation' || img.getAttribute( 'aria-hidden' ) === 'true' ) {
				return;
			}
			if ( live && ! visible( img ) ) {
				return;
			}
			if ( ! img.hasAttribute( 'alt' ) && ! img.getAttribute( 'aria-label' ) && ! img.getAttribute( 'aria-labelledby' ) ) {
				add( 'img-alt-missing', img, ( img.getAttribute( 'src' ) || '' ).split( '/' ).pop().split( '?' )[ 0 ] );
			} else if ( img.getAttribute( 'alt' ) && isFileName( img.getAttribute( 'alt' ).trim() ) ) {
				add( 'img-alt-filename', img, img.getAttribute( 'alt' ) );
			}
		} );

		// Links.
		all( 'a[href]' ).forEach( function ( a ) {
			if ( live && ! visible( a ) ) {
				return;
			}
			var name = accName( doc, a );
			if ( ! name ) {
				add( 'link-empty', a, a.getAttribute( 'href' ) );
				return;
			}
			var low = name.toLowerCase().replace( /[.…:»›→\s]+$/, '' ).trim();
			if ( vague.indexOf( low ) > -1 ) {
				add( 'link-vague', a, name );
			}
			if ( a.getAttribute( 'target' ) === '_blank' && ! /new (tab|window)|yeni sekme|neuen tab|nueva pestaña|nouvel onglet/i.test( name + ' ' + ( a.getAttribute( 'title' ) || '' ) ) ) {
				add( 'link-new-window', a, name );
			}
		} );

		// Buttons.
		all( 'button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]' ).forEach( function ( b ) {
			if ( live && ! visible( b ) ) {
				return;
			}
			var name = b.tagName.toLowerCase() === 'input' ? b.getAttribute( 'value' ) || b.getAttribute( 'aria-label' ) || ( b.getAttribute( 'type' ) === 'submit' ? 'submit' : '' ) : accName( doc, b );
			if ( ! ( name || '' ).trim() ) {
				add( 'button-empty', b );
			}
		} );

		// Form fields.
		all( 'input, select, textarea' ).forEach( function ( f ) {
			var type = ( f.getAttribute( 'type' ) || 'text' ).toLowerCase();
			if ( [ 'hidden', 'submit', 'button', 'reset', 'image' ].indexOf( type ) > -1 ) {
				return;
			}
			if ( live && ! visible( f ) ) {
				return;
			}
			var labelled = f.getAttribute( 'aria-label' ) || ( f.getAttribute( 'aria-labelledby' ) && byIdText( doc, f.getAttribute( 'aria-labelledby' ) ) ) || f.closest( 'label' ) || f.getAttribute( 'title' );
			if ( ! labelled && f.id ) {
				var lab = Array.prototype.filter.call( doc.querySelectorAll( 'label[for]' ), function ( l ) {
					return l.getAttribute( 'for' ) === f.id;
				} )[ 0 ];
				labelled = lab && text( lab );
			}
			if ( ! labelled ) {
				add( 'form-label', f, f.getAttribute( 'name' ) || type );
			}
		} );

		// Frames.
		all( 'iframe' ).forEach( function ( f ) {
			if ( f.getAttribute( 'aria-hidden' ) === 'true' || f.getAttribute( 'tabindex' ) === '-1' ) {
				return;
			}
			if ( live && ! visible( f ) ) {
				return;
			}
			if ( ! ( f.getAttribute( 'title' ) || f.getAttribute( 'aria-label' ) || '' ).trim() ) {
				add( 'iframe-title', f, ( f.getAttribute( 'src' ) || '' ).slice( 0, 80 ) );
			}
		} );

		// Media.
		all( 'video[autoplay], audio[autoplay]' ).forEach( function ( m ) {
			if ( ! m.hasAttribute( 'muted' ) || m.tagName.toLowerCase() === 'audio' ) {
				add( 'media-autoplay', m );
			}
		} );
		all( 'video' ).forEach( function ( v ) {
			if ( ! v.querySelector( 'track[kind="captions"], track[kind="subtitles"]' ) && ! v.hasAttribute( 'muted' ) ) {
				add( 'video-captions', v );
			}
		} );

		// ARIA and keyboard.
		var ids = {};
		all( '[id]' ).forEach( function ( n ) {
			var id = n.id;
			if ( ! id ) {
				return;
			}
			if ( ids[ id ] ) {
				if ( ids[ id ] === 1 ) {
					add( 'id-duplicate', n, id );
				}
				ids[ id ]++;
			} else {
				ids[ id ] = 1;
			}
		} );
		all( '[tabindex]' ).forEach( function ( n ) {
			if ( parseInt( n.getAttribute( 'tabindex' ), 10 ) > 0 ) {
				add( 'tabindex-positive', n, n.getAttribute( 'tabindex' ) );
			}
		} );
		all( '[aria-hidden="true"]' ).forEach( function ( h ) {
			var f = [ h ].concat( Array.prototype.slice.call( h.querySelectorAll( FOCUSABLE ) ) ).filter( function ( n ) {
				return n.matches( FOCUSABLE ) && n.getAttribute( 'tabindex' ) !== '-1' && ! n.disabled;
			} );
			if ( f.length ) {
				add( 'aria-hidden-focusable', f[ 0 ] );
			}
		} );

		// Live only: contrast, target size, focus outline.
		if ( live ) {
			checkContrast();
			checkTargets();
			checkFocus();
		}

		function checkContrast() {
			var count = 0;
			var walker = doc.createTreeWalker( body, 4 /* SHOW_TEXT */ );
			var parents = [];
			var node;
			while ( ( node = walker.nextNode() ) && count < 4000 ) {
				count++;
				if ( ! node.nodeValue.trim() ) {
					continue;
				}
				var p = node.parentElement;
				if ( p && parents.indexOf( p ) === -1 ) {
					parents.push( p );
				}
			}
			parents.slice( 0, 1500 ).forEach( function ( p ) {
				if ( excluded( p ) || /^(script|style|noscript|option|title)$/i.test( p.tagName ) || ! visible( p ) ) {
					return;
				}
				if ( p.closest( '.screen-reader-text, .sr-only, .visually-hidden' ) ) {
					return;
				}
				var cs = win.getComputedStyle( p );
				if ( parseFloat( cs.opacity ) === 0 ) {
					return;
				}
				var r = p.getBoundingClientRect();
				if ( r.width < 2 || r.height < 2 ) {
					return;
				}
				var fg = parseColor( cs.color );
				var bg = backgroundOf( win, p );
				if ( ! fg || ! bg ) {
					return;
				}
				if ( fg[ 3 ] < 1 ) {
					fg = blend( fg, bg );
				}
				var size = parseFloat( cs.fontSize );
				var bold = parseInt( cs.fontWeight, 10 ) >= 700 || cs.fontWeight === 'bold';
				var large = size >= 24 || ( bold && size >= 18.66 );
				var need = large ? 3 : 4.5;
				var rt = ratio( fg, bg );
				if ( rt < need ) {
					add( 'contrast-low', p, rt.toFixed( 2 ) + ':1 / ' + need + ':1', { contrast: { fg: hex( fg ), bg: hex( bg ), ratio: Math.round( rt * 100 ) / 100, need: need } } );
				}
			} );
		}

		function checkTargets() {
			all( 'button, a[href], input[type="checkbox"], input[type="radio"], input[type="button"], input[type="submit"], [role="button"], select' ).forEach( function ( n ) {
				if ( ! visible( n ) ) {
					return;
				}
				var cs = win.getComputedStyle( n );
				// Links inside a sentence are exempt.
				if ( n.tagName.toLowerCase() === 'a' && cs.display === 'inline' && n.parentElement && text( n.parentElement ).length > text( n ).length + 20 ) {
					return;
				}
				var r = n.getBoundingClientRect();
				if ( r.width >= 24 && r.height >= 24 ) {
					return;
				}
				if ( r.width === 0 || r.height === 0 ) {
					return;
				}
				// Spacing exception: a 24px circle around the centre must not
				// touch another target. Approximate with neighbours.
				var cx = r.left + r.width / 2;
				var cy = r.top + r.height / 2;
				var crowded = false;
				var near = doc.elementsFromPoint ? [ [ cx + 12, cy ], [ cx - 12, cy ], [ cx, cy + 12 ], [ cx, cy - 12 ] ] : [];
				near.forEach( function ( pt ) {
					( doc.elementsFromPoint( pt[ 0 ], pt[ 1 ] ) || [] ).some( function ( o ) {
						if ( o !== n && ! n.contains( o ) && ! o.contains( n ) && o.matches && o.matches( 'button, a[href], input, select, [role="button"]' ) ) {
							crowded = true;
							return true;
						}
						return false;
					} );
				} );
				if ( crowded ) {
					add( 'target-size', n, Math.round( r.width ) + '×' + Math.round( r.height ) + ' px' );
				}
			} );
		}

		function checkFocus() {
			// Inspect stylesheets for :focus rules that remove the outline
			// without a replacement on the same rule.
			var offenders = [];
			Array.prototype.forEach.call( doc.styleSheets || [], function ( sheet ) {
				var rules;
				try {
					rules = sheet.cssRules;
				} catch ( e ) {
					return; // Cross-origin sheet.
				}
				( function walk( list ) {
					Array.prototype.forEach.call( list || [], function ( r ) {
						if ( r.cssRules && ! r.selectorText ) {
							walk( r.cssRules );
							return;
						}
						if ( ! r.selectorText || ! /:focus(?!-within)/.test( r.selectorText ) || ! r.style ) {
							return;
						}
						var o = ( r.style.outline || '' ) + ' ' + ( r.style.outlineStyle || '' ) + ' ' + ( r.style.outlineWidth || '' );
						var removes = /\b(none|0px|0)\b/.test( o );
						var replaces = r.style.boxShadow || r.style.borderColor || r.style.backgroundColor || r.style.textDecoration || ( r.style.outlineStyle && r.style.outlineStyle !== 'none' && r.style.outlineWidth !== '0px' );
						if ( removes && ! replaces ) {
							offenders.push( r.selectorText.replace( /:focus(-visible)?/g, '' ) );
						}
					} );
				} )( rules );
			} );
			if ( ! offenders.length || doc.documentElement.classList.contains( 'nvaa-fix-focus' ) ) {
				return;
			}
			offenders.slice( 0, 20 ).forEach( function ( sel ) {
				var match;
				try {
					match = all( sel ).filter( function ( n ) {
						return n.matches( FOCUSABLE ) && visible( n );
					} )[ 0 ];
				} catch ( e ) {
					match = null;
				}
				if ( match ) {
					add( 'focus-hidden', match, sel.trim().slice( 0, 80 ) );
				}
			} );
		}

		// Landmarks list for the outline view.
		var landmarks = all( 'header, nav, main, aside, footer, form[aria-label], section[aria-label], [role="banner"], [role="navigation"], [role="main"], [role="complementary"], [role="contentinfo"], [role="search"], [role="region"]' )
			.filter( function ( n ) {
				var tag = n.tagName.toLowerCase();
				// header and footer are landmarks only outside sectioning content.
				if ( ( tag === 'header' || tag === 'footer' ) && ! n.getAttribute( 'role' ) && n.parentElement && n.parentElement.closest( 'article, aside, main, nav, section' ) ) {
					return false;
				}
				return true;
			} )
			.map( function ( n ) {
				var role = n.getAttribute( 'role' ) || { header: 'banner', nav: 'navigation', main: 'main', aside: 'complementary', footer: 'contentinfo', form: 'form', section: 'region' }[ n.tagName.toLowerCase() ];
				return { role: role, name: n.getAttribute( 'aria-label' ) || byIdText( doc, n.getAttribute( 'aria-labelledby' ) ), el: live ? n : null };
			} );

		// Clean the per-element markers.
		issues.forEach( function ( i ) {
			if ( i.el ) {
				delete i.el.__nvaaSeen;
			}
		} );

		var order = { error: 0, warning: 1, notice: 2 };
		issues.sort( function ( a, b ) {
			return order[ a.severity ] - order[ b.severity ];
		} );

		var counts = { error: 0, warning: 0, notice: 0 };
		issues.forEach( function ( i ) {
			counts[ i.severity ]++;
		} );
		var w = opts.weights || WEIGHTS;
		var penalty = counts.error * ( w.error || 0 ) + counts.warning * ( w.warning || 0 ) + counts.notice * ( w.notice || 0 );

		return {
			issues: issues,
			headings: headings,
			landmarks: landmarks,
			counts: counts,
			score: Math.max( 0, 100 - penalty ),
		};
	}

	// Elements in keyboard order (positive tabindex first).
	function tabOrder( doc ) {
		var list = Array.prototype.filter.call( doc.querySelectorAll( FOCUSABLE ), function ( n ) {
			if ( n.closest( '#nvaa-inspector-host' ) || n.disabled || n.getAttribute( 'tabindex' ) === '-1' ) {
				return false;
			}
			if ( n.closest( '[inert]' ) ) {
				return false;
			}
			if ( ! n.getClientRects().length ) {
				return false;
			}
			var cs = doc.defaultView.getComputedStyle( n );
			return cs.visibility !== 'hidden';
		} );
		var pos = list.filter( function ( n ) {
			return parseInt( n.getAttribute( 'tabindex' ), 10 ) > 0;
		} );
		pos.sort( function ( a, b ) {
			return parseInt( a.getAttribute( 'tabindex' ), 10 ) - parseInt( b.getAttribute( 'tabindex' ), 10 );
		} );
		return pos.concat(
			list.filter( function ( n ) {
				return pos.indexOf( n ) === -1;
			} )
		);
	}

	global.nvaaEngine = {
		rules: RULES,
		understanding: understanding,
		run: run,
		tabOrder: tabOrder,
		ratio: ratio,
		parseColor: parseColor,
		hex: hex,
	};
} )( window );
