'use client';

import Link from 'next/link';
import {
  Mail, Shield, Users, Zap, ArrowRight,
  CheckCircle, Bell, Lock,
  Globe, Star, ChevronRight
} from 'lucide-react';

const STEPS = [
  {
    icon: Mail,
    title: 'L\u2019email entre.',
    description: 'L\u2019IA analyse la demande et cr\u00e9e le dossier.',
  },
  {
    icon: Users,
    title: 'Le client est invit\u00e9.',
    description: 'Il d\u00e9pose ses pi\u00e8ces sur un portail s\u00e9curis\u00e9.',
  },
  {
    icon: Bell,
    title: 'Le d\u00e9lai est s\u00e9curis\u00e9.',
    description: 'Vous recevez des alertes jusqu\u2019au jour J.',
  },
];
const TESTIMONIALS = [
  {
    quote: "Avant MemoLib, je passais 3h par jour à trier mes emails. Maintenant c'est 15 minutes.",
    author: "Maître D.",
    role: "Avocate en droit des étrangers, Paris",
    rating: 5,
  },
  {
    quote: "L'alerte OQTF m'a sauvé un dossier. 48h de délai, j'aurais oublié sans MemoLib.",
    author: "Maître K.",
    role: "Avocat au barreau de Lyon",
    rating: 5,
  },
  {
    quote: "Mes clients ont un espace dédié pour suivre leur dossier. Moins d'appels, plus de confiance.",
    author: "Maître S.",
    role: "Cabinet spécialisé immigration, Marseille",
    rating: 5,
  },
];

const PRICING = [
  {
    name: 'Essai',
    price: 'Gratuit',
    period: '14 jours',
    description: 'Testez MemoLib sans engagement',
    features: [
      '3 dossiers',
      'Email → Dossier 1 clic',
      'Délais CESEDA auto',
      'Résumé IA',
    ],
    cta: 'Essai gratuit',
    href: '/auth/register?plan=PILOT',
    highlighted: false,
  },
  {
    name: 'Essentiel',
    price: '89€',
    period: '/mois',
    description: 'Pour les avocats indépendants',
    features: [
      '50 dossiers actifs',
      '1 boîte email connectée',
      'Délais CESEDA automatiques',
      'Génération documents',
      'Recherche jurisprudence',
      'Support email',
    ],
    cta: 'Commencer',
    href: '/auth/register?plan=SOLO',
    highlighted: false,
  },
  {
    name: 'Cabinet',
    price: '69€',
    period: '/utilisateur/mois',
    description: 'Pour les cabinets de 3 à 10 avocats',
    features: [
      'Tout Essentiel +',
      '200 dossiers actifs',
      '5 boîtes email',
      'Multi-utilisateurs',
      'Workflows automatisés',
      'Brouillon réponse IA',
    ],
    cta: 'Commencer',
    href: '/auth/register?plan=CABINET',
    highlighted: true,
  },
  {
    name: 'Premium',
    price: '149€',
    period: '/utilisateur/mois',
    description: 'Pour les cabinets ambitieux',
    features: [
      'Tout Cabinet +',
      'Dossiers illimités',
      'Stats tribunal (taux succès)',
      'Templates communautaires',
      'API & intégrations',
      'Support prioritaire',
    ],
    cta: 'Nous contacter',
    href: '/contact',
    highlighted: false,
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-brand-950">
      {/* Navigation */}
      <nav className="fixed top-0 w-full bg-white/90 dark:bg-brand-950/90 backdrop-blur-md z-50 border-b border-brand-100 dark:border-brand-700">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-2xl">{'\u2696\uFE0F'}</span>
            <span className="text-xl font-bold text-gray-900 dark:text-white">MemoLib</span>
          </Link>
          <div className="flex items-center gap-4 text-sm text-gray-600 dark:text-gray-300">
            <a href="#fonctionnalites" className="hidden lg:inline hover:text-gray-900 dark:hover:text-white transition-colors">Fonctionnalités</a>
            <a href="#tarifs" className="hidden lg:inline hover:text-gray-900 dark:hover:text-white transition-colors">Tarifs</a>
            <a href="#temoignages" className="hidden lg:inline hover:text-gray-900 dark:hover:text-white transition-colors">Témoignages</a>
            <Link href="/fr/demo" className="hidden md:inline hover:text-gray-900 dark:hover:text-white transition-colors">Démo</Link>
            <Link
              href="/fr/auth/login"
              className="text-brand-800 dark:text-gray-200 hover:text-mint-700 dark:hover:text-mint-200 transition-colors font-medium"
            >
              Connexion
            </Link>
            <Link
              href="/fr/auth/register?plan=PILOT"
              className="bg-brand-900 hover:bg-brand-700 text-white font-medium px-4 py-2 rounded-lg transition-colors"
            >
              Essai gratuit
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="pt-32 pb-20 px-6">
        <div className="max-w-5xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 bg-mint-100 dark:bg-brand-800 text-mint-800 dark:text-mint-200 px-4 py-1.5 rounded-full text-sm font-medium mb-8">
            <Zap className="w-4 h-4" />
            Le logiciel de gestion pour cabinets d&apos;avocats
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold text-gray-900 dark:text-white mb-6 leading-tight">
            Ne ratez plus jamais{' '}
            <span className="text-mint-700 dark:text-mint-200">une OQTF.</span>
          </h1>

          <p className="text-xl text-gray-600 dark:text-gray-300 mb-10 max-w-3xl mx-auto leading-relaxed">
            {'MemoLib automatise la collecte des pi\u00e8ces et le calcul de vos d\u00e9lais. Concentrez-vous sur le droit, on g\u00e8re l\u2019administratif.'}
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center mb-12">
            <Link
              href="/fr/auth/register?plan=PILOT"
              className="inline-flex items-center justify-center gap-2 bg-[#10B981] hover:bg-[#0E9F6E] text-brand-900 font-semibold py-4 px-8 rounded-xl transition-colors shadow-lg shadow-[#10B981]/30"
            >
              Essayer gratuitement
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link
              href="/demo/complete"
              className="inline-flex items-center justify-center gap-2 bg-white hover:bg-gray-50 dark:bg-transparent dark:hover:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white font-semibold py-4 px-8 rounded-xl transition-colors"
            >
              {'Voir la d\u00e9mo'}
              <ChevronRight className="w-5 h-5" />
            </Link>
          </div>
          <div className="flex items-center justify-center gap-8 text-sm text-gray-500 dark:text-gray-400">
            <span className="flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-mint-700 dark:text-mint-300" />
              Sans carte bancaire
            </span>
            <span className="flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-mint-700 dark:text-mint-300" />
              RGPD natif
            </span>
            <span className="flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-mint-700 dark:text-mint-300" />
              Chiffrement AES-256
            </span>
          </div>
        </div>
      </section>

      {/* Product preview */}
      <section className="pb-20 px-6">
        <div className="max-w-5xl mx-auto">
          <div className="rounded-2xl border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden bg-white dark:bg-gray-900">
            <div className="flex items-center gap-2 px-4 py-3 bg-gray-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
              <span className="w-3 h-3 rounded-full bg-gray-300 dark:bg-gray-600" />
              <span className="w-3 h-3 rounded-full bg-gray-300 dark:bg-gray-600" />
              <span className="w-3 h-3 rounded-full bg-gray-300 dark:bg-gray-600" />
            </div>
            <div
              role="img"
              aria-label={'Capture d\u2019\u00e9cran du tableau de bord MemoLib'}
              className="aspect-video flex items-center justify-center bg-brand-50 dark:bg-brand-900 text-brand-800 dark:text-mint-200 text-sm"
            >
              {'Capture d\u2019\u00e9cran du tableau de bord (\u00e0 ajouter)'}
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="fonctionnalites" className="py-20 px-6 bg-gray-50 dark:bg-gray-900">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-bold text-center text-gray-900 dark:text-white mb-12">
            Comment &ccedil;a marche
          </h2>
          <div className="grid md:grid-cols-3 gap-8">
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <div key={i} className="text-center">
                  <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#10B981]/15 flex items-center justify-center">
                    <Icon className="w-7 h-7 text-[#10B981]" />
                  </div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
                    {i + 1}. {step.title}
                  </h3>
                  <p className="text-gray-600 dark:text-gray-300">{step.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
      {/* Stats */}
      <section className="py-16 px-6 bg-brand-900">
        <div className="max-w-5xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-8 text-center text-white">
          {[
            { value: '75%', label: 'Temps économisé' },
            { value: '0', label: 'Délai raté' },
            { value: '98%', label: 'Conformité CESEDA' },
            { value: '<5min', label: 'Création dossier' },
          ].map((stat, i) => (
            <div key={i}>
              <div className="text-4xl font-bold mb-1">{stat.value}</div>
              <div className="text-white text-sm">{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Testimonials */}
      <section id="temoignages" className="py-20 px-6">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-bold text-center text-gray-900 dark:text-white mb-12">
            Ils utilisent MemoLib au quotidien
          </h2>
          <div className="grid md:grid-cols-3 gap-8">
            {TESTIMONIALS.map((t, i) => (
              <div key={i} className="bg-gray-50 dark:bg-gray-900 rounded-2xl p-8">
                <div className="flex gap-1 mb-4">
                  {Array.from({ length: t.rating }).map((_, j) => (
                    <Star key={j} className="w-4 h-4 fill-amber-400 text-amber-400" />
                  ))}
                </div>
                <p className="text-gray-700 dark:text-gray-300 mb-6 italic">&ldquo;{t.quote}&rdquo;</p>
                <div>
                  <div className="font-semibold text-gray-900 dark:text-white">{t.author}</div>
                  <div className="text-sm text-gray-500 dark:text-gray-400">{t.role}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="tarifs" className="py-20 px-6 bg-gray-50 dark:bg-gray-900">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-bold text-center text-gray-900 dark:text-white mb-4">
            Tarifs simples, sans surprise
          </h2>
          <p className="text-center text-gray-600 dark:text-gray-300 mb-12">
            Commencez gratuitement. Évoluez quand vous êtes prêt.
          </p>
          <div className="grid md:grid-cols-3 gap-8">
            {PRICING.map((plan, i) => (
              <div
                key={i}
                className={`rounded-2xl p-8 ${
                  plan.highlighted
                    ? 'bg-brand-900 text-white shadow-xl shadow-brand-900/25 scale-105'
                    : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700'
                }`}
              >
                {/* FIX A11Y: Le texte doit être clair sur le fond bleu */}
                <div className={`text-sm font-medium mb-2 ${plan.highlighted ? 'text-white' : 'text-gray-600'}`}>
                  {plan.name}
                </div>
                <div className="flex items-baseline gap-1 mb-2">
                  <span className="text-4xl font-bold">{plan.price}</span>
                  <span className={`text-sm ${plan.highlighted ? 'text-white' : 'text-gray-600'}`}>
                    {plan.period}
                  </span>
                </div>
                <p className={`text-sm mb-6 ${plan.highlighted ? 'text-white' : 'text-gray-500 dark:text-gray-400'}`}>
                  {plan.description}
                </p>
                <ul className="space-y-3 mb-8">
                  {plan.features.map((f, j) => (
                    <li key={j} className="flex items-center gap-2 text-sm">
                      <CheckCircle className={`w-4 h-4 flex-shrink-0 ${plan.highlighted ? 'text-mint-200' : 'text-mint-700 dark:text-mint-300'}`} />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href={plan.href}
                  className={`block text-center py-3 px-6 rounded-xl font-semibold transition-colors ${
                    plan.highlighted
                      ? 'bg-mint-200 text-brand-900 hover:bg-mint-300'
                      : 'bg-brand-900 text-white hover:bg-brand-700'
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section className="py-20 px-6">
        <div className="max-w-5xl mx-auto text-center">
          <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">
            Vos données sont sacrées
          </h2>
          <p className="text-gray-600 dark:text-gray-300 mb-12 max-w-2xl mx-auto">
            Secret professionnel oblige. MemoLib est conçu pour la confidentialité absolue.
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[
              { icon: Shield, label: 'RGPD natif' },
              { icon: Lock, label: 'Chiffrement AES-256' },
              { icon: Globe, label: 'Hébergement EU' },
              { icon: Users, label: 'Isolation par cabinet' },
            ].map((item, i) => {
              const Icon = item.icon;
              return (
                <div key={i} className="flex flex-col items-center gap-3 p-6">
                  <div className="w-14 h-14 bg-mint-100 dark:bg-brand-800 rounded-2xl flex items-center justify-center">
                    <Icon className="w-7 h-7 text-mint-800 dark:text-mint-200" />
                  </div>
                  <span className="font-medium text-gray-900 dark:text-white text-sm">{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-6 bg-brand-900">
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="text-3xl font-bold text-white mb-4">
            Prêt à transformer votre cabinet ?
          </h2>
          <p className="text-gray-300 mb-8">
            Rejoignez les avocats qui gagnent 3 heures par jour avec MemoLib.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/auth/register?plan=PILOT"
              className="inline-flex items-center justify-center gap-2 bg-mint-200 hover:bg-mint-300 text-brand-900 font-semibold py-4 px-8 rounded-xl transition-colors"
            >
              Démarrer l'essai gratuit
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link
              href="/demo/complete"
              className="inline-flex items-center justify-center gap-2 bg-gray-700 hover:bg-gray-600 text-white font-semibold py-4 px-8 rounded-xl transition-colors"
            >
              Voir la démo interactive
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-6 border-t border-gray-100 dark:border-gray-800">
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <span className="text-xl">{'\u2696\uFE0F'}</span>
            <span className="font-bold text-gray-900 dark:text-white">MemoLib</span>
            <span className="text-sm text-gray-500 dark:text-gray-400 ml-2">{'\u00A9'} 2026</span>
          </div>
          <div className="flex gap-6 text-sm text-gray-500 dark:text-gray-400">
            <Link href="/privacy" className="hover:text-gray-900 dark:hover:text-white transition-colors">Confidentialité</Link>
            <Link href="/faq" className="hover:text-gray-900 dark:hover:text-white transition-colors">FAQ</Link>
            <Link href="/contact" className="hover:text-gray-900 dark:hover:text-white transition-colors">Contact</Link>
            <Link href="/demo" className="hover:text-gray-900 dark:hover:text-white transition-colors">Démo</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
