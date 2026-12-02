/**
 * Neatve Access Audit – search and social checks.
 *
 * Reads a Document (live, or parsed from fetched HTML) the way a search
 * engine or a social network would and returns a checklist.
 *
 * window.nvaaSeo.run( doc, { url } ) returns
 * { checks: [], meta: {}, score: 0..100, counts: { pass, warn, fail, info } }.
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
	function sprintf() {
		if ( i18n && i18n.sprintf ) {
			return i18n.sprintf.apply( null, arguments );
		}
		var args = Array.prototype.slice.call( arguments, 1 );
		var n = 0;
		return String( arguments[ 0 ] ).replace( /%(\d+\$)?[sd]/g, function ( m, pos ) {
			return pos ? args[ parseInt( pos, 10 ) - 1 ] : args[ n++ ];
		} );
	}

	var LIMITS = { titleMin: 15, titleMax: 60, descMin: 50, descMax: 160, urlMax: 90, words: 300 };

	var GROUPS = {
		search: __( 'Search results' ),
		social: __( 'Social sharing' ),
		content: __( 'Content' ),
		tech: __( 'Technical' ),
	};

	var WEIGHT = { title: 3, description: 3, robots: 4, canonical: 2, h1: 2, lang: 1, viewport: 2, og: 2, twitter: 1, schema: 2, 'img-alt': 2, 'img-size': 1, links: 1, words: 1, favicon: 1, url: 1, schema_valid: 2 };

	function txt( n ) {
		return ( n && n.textContent ? n.textContent : '' ).replace( /\s+/g, ' ' ).trim();
	}

	function attr( doc, sel, name ) {
		var n = doc.querySelector( sel );
		return n ? ( n.getAttribute( name ) || '' ).trim() : '';
	}

	function metaName( doc, name ) {
		var list = doc.querySelectorAll( 'meta[name], meta[property]' );
		for ( var i = 0; i < list.length; i++ ) {
			var k = ( list[ i ].getAttribute( 'name' ) || list[ i ].getAttribute( 'property' ) || '' ).toLowerCase();
			if ( k === name ) {
				return ( list[ i ].getAttribute( 'content' ) || '' ).trim();
			}
		}
		return '';
	}

	function abs( href, base ) {
		try {
			return new URL( href, base ).href;
		} catch ( e ) {
			return '';
		}
	}

	// "example.com › blog › my-post" like search results show it.
	function crumbs( url ) {
		try {
			var u = new URL( url );
			var parts = u.pathname.split( '/' ).filter( Boolean ).map( function ( p ) {
				try {
					return decodeURIComponent( p );
				} catch ( e ) {
					return p;
				}
			} );
			return { host: u.hostname.replace( /^www\./, '' ), origin: u.origin, path: parts };
		} catch ( e ) {
			return { host: url, origin: url, path: [] };
		}
	}

	function schemaTypes( node, out ) {
		if ( ! node || typeof node !== 'object' ) {
			return;
		}
		if ( Array.isArray( node ) ) {
			node.forEach( function ( n ) {
				schemaTypes( n, out );
			} );
			return;
		}
		var t = node[ '@type' ];
		( Array.isArray( t ) ? t : t ? [ t ] : [] ).forEach( function ( x ) {
			if ( out.indexOf( x ) === -1 ) {
				out.push( x );
			}
		} );
		if ( node[ '@graph' ] ) {
			schemaTypes( node[ '@graph' ], out );
		}
	}

	function run( doc, opts ) {
		opts = opts || {};
		var url = opts.url || ( doc.location && doc.location.href ) || '';
		var origin = '';
		try {
			origin = new URL( url ).origin;
		} catch ( e ) {}
		var skip = '#wpadminbar, #nvaa-inspector-host, .nvaa-skip-link, script, style, noscript, template';

		/* ---- Collect ---- */

		var titleEls = doc.querySelectorAll( 'head title' );
		var title = titleEls.length ? txt( titleEls[ 0 ] ) : '';
		var descEls = Array.prototype.filter.call( doc.querySelectorAll( 'meta[name]' ), function ( m ) {
			return ( m.getAttribute( 'name' ) || '' ).toLowerCase() === 'description';
		} );
		var description = descEls.length ? ( descEls[ 0 ].getAttribute( 'content' ) || '' ).trim() : '';
		var canonEls = doc.querySelectorAll( 'link[rel~="canonical"]' );
		var canonical = canonEls.length ? abs( canonEls[ 0 ].getAttribute( 'href' ) || '', url ) : '';
		var robots = ( metaName( doc, 'robots' ) + ',' + metaName( doc, 'googlebot' ) ).toLowerCase();
		var noindex = /(^|[\s,])(noindex|none)([\s,]|$)/.test( robots );
		var nofollow = /(^|[\s,])(nofollow|none)([\s,]|$)/.test( robots );
		var lang = doc.documentElement ? doc.documentElement.getAttribute( 'lang' ) || '' : '';
		var viewport = metaName( doc, 'viewport' );
		var favicon = attr( doc, 'link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]', 'href' );

		var og = {};
		[ 'og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'og:site_name', 'og:image:alt' ].forEach( function ( k ) {
			og[ k ] = metaName( doc, k );
		} );
		if ( og[ 'og:image' ] ) {
			og[ 'og:image' ] = abs( og[ 'og:image' ], url );
		}
		var tw = {};
		[ 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:site' ].forEach( function ( k ) {
			tw[ k ] = metaName( doc, k );
		} );

		var types = [];
		var schemaErrors = 0;
		var ld = doc.querySelectorAll( 'script[type="application/ld+json"]' );
		Array.prototype.forEach.call( ld, function ( s ) {
			try {
				schemaTypes( JSON.parse( s.textContent || 'null' ), types );
			} catch ( e ) {
				schemaErrors++;
			}
		} );
		Array.prototype.forEach.call( doc.querySelectorAll( '[itemtype]' ), function ( n ) {
			var t = ( n.getAttribute( 'itemtype' ) || '' ).split( '/' ).pop();
			if ( t && types.indexOf( t ) === -1 ) {
				types.push( t );
			}
		} );

		var hreflang = Array.prototype.map.call( doc.querySelectorAll( 'link[rel="alternate"][hreflang]' ), function ( l ) {
			return { lang: l.getAttribute( 'hreflang' ), href: abs( l.getAttribute( 'href' ) || '', url ) };
		} );

		var body = doc.body;
		var main = doc.querySelector( 'main, [role="main"], #main, #content, .site-main, article' ) || body;
		var h1s = body
			? Array.prototype.filter.call( body.querySelectorAll( 'h1' ), function ( h ) {
					return ! h.closest( skip );
			  } )
			: [];

		var words = 0;
		if ( main ) {
			var clone = main.cloneNode( true );
			Array.prototype.forEach.call( clone.querySelectorAll( skip + ', nav, header, footer, aside, form' ), function ( n ) {
				n.parentNode.removeChild( n );
			} );
			var t = txt( clone );
			words = t ? t.split( ' ' ).length : 0;
		}

		var imgs = body
			? Array.prototype.filter.call( body.querySelectorAll( 'img' ), function ( i ) {
					return ! i.closest( skip );
			  } )
			: [];
		var noAlt = imgs.filter( function ( i ) {
			return ! i.hasAttribute( 'alt' );
		} ).length;
		var noSize = imgs.filter( function ( i ) {
			return ! ( i.getAttribute( 'width' ) && i.getAttribute( 'height' ) ) && ! /aspect-ratio/.test( i.getAttribute( 'style' ) || '' );
		} ).length;

		var internal = 0;
		var external = 0;
		var nofollowLinks = 0;
		if ( main ) {
			Array.prototype.forEach.call( main.querySelectorAll( 'a[href]' ), function ( a ) {
				if ( a.closest( skip ) ) {
					return;
				}
				var h = a.getAttribute( 'href' ) || '';
				if ( ! h || h.charAt( 0 ) === '#' || /^(mailto|tel|javascript):/i.test( h ) ) {
					return;
				}
				var u = abs( h, url );
				if ( origin && u.indexOf( origin ) === 0 ) {
					internal++;
				} else {
					external++;
				}
				if ( /nofollow|sponsored|ugc/i.test( a.getAttribute( 'rel' ) || '' ) ) {
					nofollowLinks++;
				}
			} );
		}

		var meta = {
			url: url,
			title: title,
			description: description,
			canonical: canonical,
			robots: robots.replace( /^,|,$/g, '' ),
			noindex: noindex,
			lang: lang,
			og: og,
			twitter: tw,
			schema: types,
			hreflang: hreflang,
			h1: h1s.length ? txt( h1s[ 0 ] ) : '',
			words: words,
			images: { total: imgs.length, noAlt: noAlt, noSize: noSize },
			links: { internal: internal, external: external, nofollow: nofollowLinks },
			favicon: favicon ? abs( favicon, url ) : '',
			crumbs: crumbs( canonical || url ),
		};

		/* ---- Judge ---- */

		var checks = [];
		function add( id, group, status, title, detail, help ) {
			checks.push( { id: id, group: group, status: status, title: title, detail: detail || '', help: help || '' } );
		}

		// Search results.
		// Search results and 404 pages are meant to stay out of search engines.
		var utility = !! body && /(^|\s)(search-results|search-no-results|error404)(\s|$)/.test( body.className || '' );
		if ( utility ) {
			add( 'robots', 'search', 'info', __( 'This kind of page is not meant to be listed' ), meta.robots, __( 'Search results and "not found" pages should stay out of search engines. The other checks matter less here.' ) );
		} else if ( noindex ) {
			add( 'robots', 'search', 'fail', __( 'Hidden from search engines' ), meta.robots, __( 'This page asks search engines not to list it (noindex). If that is not on purpose, untick "Hide from search results" for the page, or check Settings → Reading → Search engine visibility.' ) );
		} else {
			add( 'robots', 'search', 'pass', __( 'Search engines may list this page' ), meta.robots || 'index, follow' );
		}

		if ( ! title ) {
			add( 'title', 'search', 'fail', __( 'No page title' ), '', __( 'Search results show the title as the blue link. Make sure the theme supports title-tag.' ) );
		} else if ( title.length > LIMITS.titleMax ) {
			add( 'title', 'search', 'warn', sprintf( __( 'Title is long (%d characters)' ), title.length ), title, sprintf( __( 'Search engines usually cut titles after about %d characters. Put the important words first.' ), LIMITS.titleMax ) );
		} else if ( title.length < LIMITS.titleMin ) {
			add( 'title', 'search', 'warn', sprintf( __( 'Title is short (%d characters)' ), title.length ), title, __( 'A few more descriptive words help people pick your result.' ) );
		} else if ( titleEls.length > 1 ) {
			add( 'title', 'search', 'warn', __( 'More than one title element' ), title, __( 'A theme or plugin prints a second <title>. Keep only one.' ) );
		} else {
			add( 'title', 'search', 'pass', sprintf( __( 'Title length is good (%d characters)' ), title.length ), title );
		}

		if ( ! description ) {
			add( 'description', 'search', 'fail', __( 'No meta description' ), '', __( 'Without one, search engines pick a random sentence from the page. Write one or two sentences that sell the page, or switch on Search & social output to generate one from the excerpt.' ) );
		} else if ( descEls.length > 1 ) {
			add( 'description', 'search', 'warn', __( 'More than one meta description' ), description, __( 'Two plugins print a description. Turn one of them off.' ) );
		} else if ( description.length > LIMITS.descMax ) {
			add( 'description', 'search', 'warn', sprintf( __( 'Description is long (%d characters)' ), description.length ), description, sprintf( __( 'About %d characters show in results. The rest is cut off.' ), LIMITS.descMax ) );
		} else if ( description.length < LIMITS.descMin ) {
			add( 'description', 'search', 'warn', sprintf( __( 'Description is short (%d characters)' ), description.length ), description, __( 'Aim for 120 to 160 characters that say why someone should click.' ) );
		} else {
			add( 'description', 'search', 'pass', sprintf( __( 'Meta description is good (%d characters)' ), description.length ), description );
		}

		if ( canonEls.length > 1 ) {
			add( 'canonical', 'search', 'fail', __( 'Several canonical links' ), '', __( 'Search engines may ignore all of them. Keep one.' ) );
		} else if ( ! canonical ) {
			add( 'canonical', 'search', 'warn', __( 'No canonical link' ), '', __( 'A canonical link tells search engines which address is the original when the same page is reachable in several ways.' ) );
		} else {
			add( 'canonical', 'search', 'pass', __( 'Canonical link is set' ), canonical );
		}

		var path = meta.crumbs.path.join( '/' );
		if ( /[?&](p|page_id)=\d+/.test( url ) ) {
			add( 'url', 'search', 'warn', __( 'Address uses plain permalinks' ), url, __( 'Addresses like ?p=123 say nothing to people or search engines. Choose "Post name" in Settings → Permalinks.' ) );
		} else if ( url.length > LIMITS.urlMax ) {
			add( 'url', 'search', 'warn', __( 'Address is very long' ), url, __( 'Short, readable addresses are easier to share and to trust.' ) );
		} else {
			add( 'url', 'search', 'pass', __( 'Address is short and readable' ), meta.crumbs.host + ( path ? '/' + path : '' ) );
		}

		// Social.
		var missingOg = [ 'og:title', 'og:description', 'og:image' ].filter( function ( k ) {
			return ! og[ k ];
		} );
		if ( missingOg.length === 3 ) {
			add( 'og', 'social', 'fail', __( 'No Open Graph tags' ), '', __( 'Shared links on Facebook, LinkedIn, WhatsApp and Slack will look plain. Switch on Search & social output, or add og:title, og:description and og:image.' ) );
		} else if ( missingOg.length ) {
			add( 'og', 'social', 'warn', __( 'Some Open Graph tags are missing' ), missingOg.join( ', ' ), __( 'og:image matters most: posts with a picture get far more clicks. Set a featured image or a default share image.' ) );
		} else {
			add( 'og', 'social', 'pass', __( 'Open Graph tags are complete' ), og[ 'og:title' ] );
		}
		if ( og[ 'og:image' ] && ! og[ 'og:image:alt' ] ) {
			add( 'og-alt', 'social', 'info', __( 'Share image has no description' ), '', __( 'og:image:alt lets screen reader users on social networks know what the picture shows. It comes from the image alt text.' ) );
		}
		if ( ! tw[ 'twitter:card' ] ) {
			add( 'twitter', 'social', 'warn', __( 'No X (Twitter) card' ), '', __( 'Add twitter:card so links show a large picture on X.' ) );
		} else {
			add( 'twitter', 'social', 'pass', sprintf( __( 'X card: %s' ), tw[ 'twitter:card' ] ), tw[ 'twitter:site' ] );
		}

		// Content.
		if ( ! h1s.length ) {
			add( 'h1', 'content', 'warn', __( 'No main heading (h1)' ), '', __( 'The h1 tells people and search engines what the page is about.' ) );
		} else if ( h1s.length > 1 ) {
			add( 'h1', 'content', 'warn', sprintf( __( '%d main headings (h1)' ), h1s.length ), meta.h1, __( 'Use one h1 for the page title and h2 for the sections.' ) );
		} else {
			add( 'h1', 'content', 'pass', __( 'One main heading' ), meta.h1 );
		}
		if ( words < LIMITS.words ) {
			add( 'words', 'content', 'info', sprintf( __( '%d words of main content' ), words ), '', __( 'Thin pages rarely rank. That is fine for contact or archive pages; articles usually need more depth.' ) );
		} else {
			add( 'words', 'content', 'pass', sprintf( __( '%d words of main content' ), words ) );
		}
		if ( noAlt ) {
			add( 'img-alt', 'content', 'fail', sprintf( __( '%d images without alt text' ), noAlt ), '', __( 'Image search and screen readers both rely on alt text. Use the Alt text tab to fill them in bulk.' ) );
		} else if ( imgs.length ) {
			add( 'img-alt', 'content', 'pass', sprintf( __( 'All %d images have alt text' ), imgs.length ) );
		}
		if ( main && main !== body ) {
			if ( ! internal ) {
				add( 'links', 'content', 'warn', __( 'No links to your other pages' ), '', __( 'Internal links help visitors keep reading and help search engines find your other pages.' ) );
			} else {
				add( 'links', 'content', 'pass', sprintf( __( '%1$d internal and %2$d external links' ), internal, external ) );
			}
		}

		// Technical.
		if ( ! lang ) {
			add( 'lang', 'tech', 'fail', __( 'Page language is not set' ), '', __( 'Search engines use it to show the page to the right audience.' ) );
		} else {
			add( 'lang', 'tech', 'pass', sprintf( __( 'Language: %s' ), lang ) );
		}
		if ( ! viewport ) {
			add( 'viewport', 'tech', 'fail', __( 'Not set up for phones' ), '', __( 'There is no viewport meta tag, so phones show a shrunken desktop page. Search engines rank by the mobile version.' ) );
		} else {
			add( 'viewport', 'tech', 'pass', __( 'Mobile viewport is set' ), viewport );
		}
		if ( schemaErrors ) {
			add( 'schema_valid', 'tech', 'fail', __( 'Structured data cannot be read' ), '', __( 'A JSON-LD block has a syntax error, so search engines ignore it.' ) );
		}
		if ( ! types.length ) {
			add( 'schema', 'tech', 'warn', __( 'No structured data' ), '', __( 'Structured data (schema.org) can earn rich results such as breadcrumbs, article dates and site name. Switch on Search & social output to add it.' ) );
		} else {
			add( 'schema', 'tech', 'pass', __( 'Structured data found' ), types.slice( 0, 8 ).join( ', ' ) );
		}
		if ( imgs.length && noSize ) {
			add( 'img-size', 'tech', 'warn', sprintf( __( '%d images without width and height' ), noSize ), '', __( 'The page jumps while images load (layout shift), which hurts Core Web Vitals. Insert images through the editor so WordPress adds the size.' ) );
		} else if ( imgs.length ) {
			add( 'img-size', 'tech', 'pass', __( 'Images reserve their space' ) );
		}
		if ( ! favicon ) {
			add( 'favicon', 'tech', 'warn', __( 'No site icon' ), '', __( 'Search results and browser tabs show a site icon next to your name. Set one in Appearance → Customize → Site Identity, or in the Site Editor.' ) );
		} else {
			add( 'favicon', 'tech', 'pass', __( 'Site icon is set' ) );
		}
		if ( hreflang.length ) {
			add( 'hreflang', 'tech', 'info', sprintf( __( '%d language versions linked' ), hreflang.length ), hreflang.map( function ( h ) {
				return h.lang;
			} ).join( ', ' ) );
		}
		if ( nofollow && ! noindex ) {
			add( 'nofollow', 'tech', 'info', __( 'Links on this page are not followed' ), meta.robots, __( 'The robots tag says nofollow, so search engines will not follow links from here.' ) );
		}

		/* ---- Score ---- */

		var got = 0;
		var max = 0;
		var counts = { pass: 0, warn: 0, fail: 0, info: 0 };
		checks.forEach( function ( c ) {
			counts[ c.status ]++;
			if ( c.status === 'info' ) {
				return;
			}
			var w = WEIGHT[ c.id ] || 1;
			max += w;
			got += c.status === 'pass' ? w : c.status === 'warn' ? w / 2 : 0;
		} );
		var order = { fail: 0, warn: 1, info: 2, pass: 3 };
		checks.sort( function ( a, b ) {
			return order[ a.status ] - order[ b.status ];
		} );

		return {
			checks: checks,
			meta: meta,
			counts: counts,
			score: max ? Math.round( ( 100 * got ) / max ) : 0,
		};
	}

	global.nvaaSeo = {
		run: run,
		crumbs: crumbs,
		groups: GROUPS,
		limits: LIMITS,
	};
} )( window );
