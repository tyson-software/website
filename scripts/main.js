/**
 * Tyson Software — Core Orchestration
 * Sticky header state, hero spotlight ambient shift, scroll reveal choreography,
 * active nav highlighting, mobile navigation drawer, and interactive app previews.
 */

import { initChessPreview } from './chess-preview.js';
import { initLyriaPreview } from './lyria-preview.js';
import { initSundayPreview } from './sunday-preview.js';

function initHeaderAndNav() {
  const header = document.getElementById('site-header');
  const mobileBtn = document.getElementById('mobile-menu-btn');
  const mobileDrawer = document.getElementById('mobile-drawer');
  const mobileBackdrop = document.getElementById('mobile-backdrop');
  const navLinks = Array.from(document.querySelectorAll('.nav-link'));

  if (header) {
    const updateScrollState = () => {
      header.classList.toggle('is-scrolled', window.scrollY > 18);
    };
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
  }

  if (mobileBtn && mobileDrawer) {
    const setOpen = (open) => {
      mobileDrawer.classList.toggle('is-open', open);
      mobileDrawer.setAttribute('aria-hidden', String(!open));
      if (mobileBackdrop) {
        mobileBackdrop.classList.toggle('is-open', open);
        mobileBackdrop.setAttribute('aria-hidden', String(!open));
      }
      mobileBtn.setAttribute('aria-expanded', String(open));
      mobileBtn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    };

    mobileBtn.addEventListener('click', () => {
      setOpen(!mobileDrawer.classList.contains('is-open'));
    });

    if (mobileBackdrop) {
      mobileBackdrop.addEventListener('click', () => setOpen(false));
    }

    mobileDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => setOpen(false));
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && mobileDrawer.classList.contains('is-open')) {
        setOpen(false);
        mobileBtn.focus();
      }
    });
  }

  // Highlight active section in desktop nav
  if (navLinks.length > 0) {
    const sections = ['top', 'lyria-journal', 'sunday-voice', 'just-dont-blunder', 'ethos', 'grok-bot', 'contact']
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    const setActiveNav = (activeId) => {
      navLinks.forEach((link) => {
        link.classList.toggle('is-active', link.dataset.navTarget === activeId);
      });
    };

    let rafId = 0;
    const updateActiveNav = () => {
      rafId = 0;
      if (window.scrollY < 100) {
        setActiveNav('');
        return;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40) {
        setActiveNav('contact');
        return;
      }

      const threshold = window.innerHeight * 0.38;
      let activeId = '';
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= threshold) {
          activeId = section.id;
        }
      }
      setActiveNav(activeId);
    };

    const scheduleNavUpdate = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateActiveNav);
      }
    };

    updateActiveNav();
    window.addEventListener('scroll', scheduleNavUpdate, { passive: true });
    window.addEventListener('resize', scheduleNavUpdate, { passive: true });
  }
}

function initHeroSpotlight() {
  const hero = document.querySelector('.hero');
  const railItems = Array.from(document.querySelectorAll('.app-rail-item'));
  if (!hero || railItems.length === 0) return;

  railItems.forEach((item) => {
    const target = item.dataset.spotlightTarget || 'default';
    const activate = () => {
      hero.dataset.spotlight = target;
    };
    const reset = () => {
      hero.dataset.spotlight = 'default';
    };

    item.addEventListener('mouseenter', activate);
    item.addEventListener('focus', activate);
    item.addEventListener('mouseleave', reset);
    item.addEventListener('blur', reset);
  });
}

function initScrollReveals() {
  const elements = Array.from(document.querySelectorAll('.reveal'));
  if (elements.length === 0) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || !('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );

  elements.forEach((el) => observer.observe(el));
}

document.addEventListener('DOMContentLoaded', () => {
  initHeaderAndNav();
  initHeroSpotlight();
  initScrollReveals();
  initChessPreview();
  initLyriaPreview();
  initSundayPreview();
});
