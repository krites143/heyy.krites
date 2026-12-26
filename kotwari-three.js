/**
 * Kotwari International — Three.js 3D Hero Experience
 * Renders a subtle, performance-tuned WebGL scene (orbital global trade network
 * & golden harvest particle field) inside #heroParticles, respecting
 * prefers-reduced-motion, visibility, and mobile device budgets.
 */
(function () {
  'use strict';

  var activeState = null;

  function createGlowTexture() {
    var size = 64;
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');
    if (!ctx) return null;
    var grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 248, 225, 1)');
    grad.addColorStop(0.35, 'rgba(223, 191, 131, 0.85)');
    grad.addColorStop(0.7, 'rgba(197, 161, 91, 0.25)');
    grad.addColorStop(1, 'rgba(197, 161, 91, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    var tex = new window.THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function disposeHero() {
    if (!activeState) return;
    if (activeState.rafId) {
      cancelAnimationFrame(activeState.rafId);
      activeState.rafId = null;
    }
    if (activeState.observer) {
      activeState.observer.disconnect();
    }
    if (activeState.onResize) {
      window.removeEventListener('resize', activeState.onResize);
    }
    if (activeState.onVisibility) {
      document.removeEventListener('visibilitychange', activeState.onVisibility);
    }
    if (activeState.hero && activeState.onMouseMove) {
      activeState.hero.removeEventListener('mousemove', activeState.onMouseMove);
    }
    if (activeState.hero && activeState.onMouseLeave) {
      activeState.hero.removeEventListener('mouseleave', activeState.onMouseLeave);
    }
    if (activeState.disposables) {
      activeState.disposables.forEach(function (item) {
        if (item && typeof item.dispose === 'function') {
          item.dispose();
        }
      });
    }
    if (activeState.renderer) {
      activeState.renderer.dispose();
    }
    activeState = null;
  }

  function initHero(canvas) {
    if (!canvas || !window.THREE) return false;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }

    disposeHero();

    var THREE = window.THREE;
    var hero = canvas.closest('.hero') || document.querySelector('.hero');
    var width = canvas.offsetWidth || (hero ? hero.clientWidth : window.innerWidth) || 1280;
    var height = canvas.offsetHeight || (hero ? hero.clientHeight : 540) || 540;

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance'
      });
    } catch (e) {
      return false;
    }

    var pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(45, width / Math.max(height, 1), 0.1, 100);
    camera.position.set(0, 0, 14);

    var disposables = [];
    var isMobile = window.innerWidth <= 768;

    // Root group for subtle parallax
    var rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Orbital Global Trade Network (wireframe geodesic sphere + glowing nodes)
    var globeGroup = new THREE.Group();
    globeGroup.position.set(isMobile ? 0 : 3.4, isMobile ? 0.3 : -0.1, -1.5);
    rootGroup.add(globeGroup);

    var globeRadius = isMobile ? 2.4 : 3.1;
    var icoGeo = new THREE.IcosahedronGeometry(globeRadius, isMobile ? 1 : 2);
    var wireGeo = new THREE.WireframeGeometry(icoGeo);
    var wireMat = new THREE.LineBasicMaterial({
      color: 0xdfbf83,
      transparent: true,
      opacity: 0.14
    });
    var wireMesh = new THREE.LineSegments(wireGeo, wireMat);
    globeGroup.add(wireMesh);
    disposables.push(icoGeo, wireGeo, wireMat);

    var glowTex = createGlowTexture();
    if (glowTex) disposables.push(glowTex);

    var nodeMat = new THREE.PointsMaterial({
      color: 0xf4dca8,
      size: isMobile ? 0.14 : 0.16,
      map: glowTex || null,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var nodePoints = new THREE.Points(icoGeo, nodeMat);
    globeGroup.add(nodePoints);
    disposables.push(nodeMat);

    // 2. Subtle Golden Orbital Rings
    var ring1Geo = new THREE.TorusGeometry(globeRadius * 1.24, 0.012, 8, 96);
    var ring1Mat = new THREE.MeshBasicMaterial({
      color: 0xc5a15b,
      transparent: true,
      opacity: 0.22
    });
    var ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1.rotation.set(Math.PI * 0.38, Math.PI * 0.12, 0);
    globeGroup.add(ring1);
    disposables.push(ring1Geo, ring1Mat);

    var ring2Geo = new THREE.TorusGeometry(globeRadius * 1.42, 0.009, 8, 96);
    var ring2Mat = new THREE.MeshBasicMaterial({
      color: 0xf8f5ed,
      transparent: true,
      opacity: 0.12
    });
    var ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2.rotation.set(-Math.PI * 0.3, Math.PI * 0.22, Math.PI * 0.15);
    globeGroup.add(ring2);
    disposables.push(ring2Geo, ring2Mat);

    // 3. Golden & Ivory Harvest Particle Field
    var particleCount = isMobile ? 95 : 210;
    var positions = new Float32Array(particleCount * 3);
    var colors = new Float32Array(particleCount * 3);
    var speeds = new Float32Array(particleCount);
    var phases = new Float32Array(particleCount);

    var goldColor = new THREE.Color(0xdfbf83);
    var warmGold = new THREE.Color(0xc5a15b);
    var creamColor = new THREE.Color(0xf8f5ed);

    for (var i = 0; i < particleCount; i++) {
      var i3 = i * 3;
      positions[i3] = (Math.random() - 0.5) * 24;
      positions[i3 + 1] = (Math.random() - 0.5) * 13;
      positions[i3 + 2] = (Math.random() - 0.5) * 10 - 2;

      var pick = Math.random();
      var c = pick < 0.55 ? goldColor : (pick < 0.85 ? warmGold : creamColor);
      colors[i3] = c.r;
      colors[i3 + 1] = c.g;
      colors[i3 + 2] = c.b;

      speeds[i] = 0.25 + Math.random() * 0.55;
      phases[i] = Math.random() * Math.PI * 2;
    }

    var particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    var particleMat = new THREE.PointsMaterial({
      size: isMobile ? 0.24 : 0.22,
      map: glowTex || null,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    var particleSystem = new THREE.Points(particleGeo, particleMat);
    rootGroup.add(particleSystem);
    disposables.push(particleGeo, particleMat);

    var targetX = 0;
    var targetY = 0;
    var currentX = 0;
    var currentY = 0;
    var isVisible = true;
    var isTabActive = !document.hidden;
    var clock = new THREE.Clock();

    function onMouseMove(e) {
      if (!hero) return;
      var rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.9;
      targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.6;
    }

    function onMouseLeave() {
      targetX = 0;
      targetY = 0;
    }

    if (hero) {
      hero.addEventListener('mousemove', onMouseMove, { passive: true });
      hero.addEventListener('mouseleave', onMouseLeave, { passive: true });
    }

    function onResize() {
      if (!canvas || !renderer) return;
      var w = canvas.offsetWidth || (hero ? hero.clientWidth : window.innerWidth) || 1280;
      var h = canvas.offsetHeight || (hero ? hero.clientHeight : 540) || 540;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
    }
    window.addEventListener('resize', onResize, { passive: true });

    function scheduleNextFrame() {
      if (!activeState || activeState.rafId) return;
      if (isVisible && isTabActive) {
        activeState.rafId = requestAnimationFrame(animate);
      }
    }

    function stopLoop() {
      if (activeState && activeState.rafId) {
        cancelAnimationFrame(activeState.rafId);
        activeState.rafId = null;
      }
    }

    function onVisibility() {
      isTabActive = !document.hidden;
      if (isTabActive && isVisible) {
        clock.getDelta();
        scheduleNextFrame();
      } else {
        stopLoop();
      }
    }
    document.addEventListener('visibilitychange', onVisibility);

    var observer = null;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(function (entries) {
        if (!entries || !entries.length) return;
        isVisible = entries[0].isIntersecting;
        if (isVisible && isTabActive) {
          clock.getDelta();
          scheduleNextFrame();
        } else {
          stopLoop();
        }
      }, { threshold: 0.05 });
      observer.observe(canvas);
    }

    function animate() {
      if (!activeState) return;
      activeState.rafId = null;
      if (!isVisible || !isTabActive) return;

      var elapsed = clock.getElapsedTime();

      currentX += (targetX - currentX) * 0.045;
      currentY += (targetY - currentY) * 0.045;

      rootGroup.rotation.y = currentX * 0.18;
      rootGroup.rotation.x = -currentY * 0.14;

      globeGroup.rotation.y = elapsed * 0.08 + currentX * 0.25;
      globeGroup.rotation.x = Math.sin(elapsed * 0.15) * 0.08 - currentY * 0.15;

      ring1.rotation.z = elapsed * 0.11;
      ring2.rotation.z = -elapsed * 0.07;

      var posAttr = particleGeo.getAttribute('position');
      var arr = posAttr.array;
      for (var j = 0; j < particleCount; j++) {
        var idx = j * 3;
        arr[idx + 1] += Math.sin(elapsed * speeds[j] + phases[j]) * 0.0028;
        arr[idx] += Math.cos(elapsed * speeds[j] * 0.6 + phases[j]) * 0.0014;
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
      scheduleNextFrame();
    }

    activeState = {
      rafId: null,
      renderer: renderer,
      observer: observer,
      hero: hero,
      onResize: onResize,
      onVisibility: onVisibility,
      onMouseMove: onMouseMove,
      onMouseLeave: onMouseLeave,
      disposables: disposables
    };

    renderer.render(scene, camera);
    scheduleNextFrame();
    return true;
  }

  window.KotwariThree = {
    initHero: initHero,
    disposeHero: disposeHero
  };
})();
