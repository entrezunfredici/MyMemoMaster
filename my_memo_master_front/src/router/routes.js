import { api } from '@/helpers/api'

const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('../pages/HomePage.vue'),
    meta: {
      title: 'Accueil',
      private: false
    }
  },
  {
    path: '/exercises',
    name: 'exercises',
    component: () => import('../pages/ExercisesPage.vue'),
    meta: {
      title: 'Exercices',
      private: true,
    },
  },
  {
    path: '/exercises/:id',
    name: 'exercise-detail',
    component: () => import('../pages/ExerciseDetailPage.vue'),
    meta: {
      title: 'Détail de l\'exercice',
      private: true,
    },
  },
  {
    path: '/onboarding',
    name: 'onboarding',
    component: () => import('../pages/OnboardingPage.vue'),
    meta: {
      title: 'Onboarding',
      private: true
    }
  },
  {
    path: '/tutorials',
    name: 'tutorials',
    component: () => import('../pages/TutorialsPage.vue'),
    meta: {
      title: 'Tutoriels',
      private: false
    }
  },
  {
    path: '/credits',
    name: 'credits',
    component: () => import('../pages/CreditsPage.vue'),
    meta: {
      title: 'Credits',
      private: false
    }
  },
  {
    path: '/flashcards',
    name: 'flashcards',
    component: () => import('../pages/FlashcardsPage.vue'),
    meta: {
      title: 'Flashcards',
      private: true
    }
  },
  {
    path: '/flashcards/:systemId/cards',
    name: 'flashcards.cards',
    component: () => import('../pages/FlashcardsCardsPage.vue'),
    meta: {
      title: 'Gestion des cartes',
      private: true
    }
  },
  {
    path: '/flashcardssession/:systemId',
    name: 'flashcardssession',
    component: () => import('../pages/FlashcardsSessionPage.vue'),
    meta: {
      title: 'Session de Flashcards',
      private: true
    }
  },
  {
    path: '/mindmaps',
    name: 'mindmaps',
    component: () => import('../pages/MindmapsPage.vue'),
    meta: {
      title: 'Mindmaps',
      private: true
    }
  },
  {
    path: '/whiteboards',
    name: 'whiteboards',
    component: () => import('../pages/WhiteboardsPage.vue'),
    meta: {
      title: 'Tableaux blancs',
      private: true
    }
  },
  {
    path: '/whiteboards/:id(\\d+)',
    name: 'whiteboard',
    component: () => import('../pages/WhiteboardPage.vue'),
    meta: {
      title: 'Tableau blanc',
      private: true
    }
  },
  {
    // Publique : ouverte par n'importe qui possédant le lien (lecture seule)
    path: '/partage/carte/:token',
    name: 'mindmap-shared',
    component: () => import('../pages/MindmapSharedPage.vue'),
    meta: {
      title: 'Carte partagée',
      // Sans la barre latérale ni l'en-tête de l'application (visiteur sans compte)
      bare: true
    }
  },
  {
    path: '/calendar',
    name: 'calendar',
    component: () => import('../pages/CalendarPage.vue'),
    meta: {
      title: 'Calendrier',
      private: true
    }
  },
  {
    path: '/todo',
    name: 'todo',
    component: () => import('../pages/TodoPage.vue'),
    meta: {
      title: 'To-do',
      private: true
    }
  },
  {
    path: '/profile',
    name: 'profile',
    component: () => import('../pages/ProfilePage.vue'),
    meta: {
      title: 'Profile',
      private: true
    }
  },
  {
    path: '/profile/badges',
    name: 'badges',
    component: () => import('../pages/BadgesPage.vue'),
    meta: {
      title: 'Mes badges',
      private: true
    }
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('../pages/SettingsPage.vue'),
    meta: {
      title: 'Settings',
      private: true
    }
  },
  {
    path: '/create-test',
    name: 'create.test',
    component: () => import('../pages/CreateTestPage.vue'),
    meta: {
      title: 'Create Test',
      private: true
    }
  },
  {
    path: '/classroom',
    name: 'classroom',
    component: () => import('../pages/ClassroomPage.vue'),
    meta: {
      title: 'Class Group',
      private: true
    }
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('../pages/AdminPage.vue'),
    meta: {
      title: 'Administration',
      private: true,
      roles: [1]
    }
  },
  {
    path: '/moderation',
    name: 'moderation',
    component: () => import('../pages/ModerationPage.vue'),
    meta: {
      title: 'Modération',
      private: true,
      roles: [1, 4, 5]
    }
  },
  {
    path: '/kpi',
    name: 'kpi',
    component: () => import('../pages/KpiPage.vue'),
    meta: {
      title: 'Ma Progression',
      private: true
    }
  },
  {
    path: '/subjects',
    name: 'subjects',
    component: () => import('../pages/SubjectsPage.vue'),
    meta: {
      title: 'Mes contenus par sujet',
      private: true
    }
  },
  // ==================== AUTH & ACCOUNT ====================
  {
    path: '/auth',
    name: 'auth',
    component: () => import('../pages/login/ConnexionPage.vue'),
    meta: {
      title: 'Authentification',
      private: false
    }
  },
  {
    // Retour de redirection du fournisseur OAuth (URI à déclarer chez Google, GitHub, Microsoft)
    path: '/oauth/callback/:provider',
    name: 'oauth-callback',
    component: () => import('../pages/login/OAuthCallbackPage.vue'),
    meta: {
      title: 'Connexion en cours',
      private: false
    }
  },
  {
    // Retour OAuth de l'application Android (App Link) : ouvert par l'application, ou dans un navigateur si
    // l'application n'a pas pu le recevoir (la page explique alors quoi faire)
    path: '/oauth/callback/:provider/app',
    name: 'oauth-callback-app',
    component: () => import('../pages/login/OAuthCallbackPage.vue'),
    meta: {
      title: 'Connexion en cours',
      private: false,
      appReturn: true
    }
  },
  {
    path: '/forgot-password',
    name: 'forgot-password',
    component: () => import('../pages/ForgotPasswordPage.vue'),
    meta: {
      title: 'Mot de passe oublié',
      private: false
    }
  },
  {
    path: '/reset-password',
    name: 'reset-password',
    component: () => import('../pages/ResetPasswordPage.vue'),
    meta: {
      title: 'Réinitialiser le mot de passe',
      private: false
    }
  },
  {
    path: '/verify-email',
    name: 'verify-email',
    component: () => import('../pages/VerifyEmailPage.vue'),
    meta: {
      title: 'Vérification email',
      private: false
    }
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('../pages/register/InscriptionPage.vue'),
    // Vérifie la limite MAX_USERS avant d'afficher le formulaire d'inscription
    beforeEnter: async () => {
      const resp = await api.get('users/registration-status')
      if (resp?.data?.open === false) return { path: '/registration-full' }
      return true
    },
    meta: {
      title: 'register',
      private: false
    }
  },
  {
    path: '/registration-full',
    name: 'registration-full',
    component: () => import('../pages/register/RegistrationFullPage.vue'),
    meta: {
      title: 'Inscriptions complètes',
      private: false
    }
  },
  {
    path: '/account',
    name: 'account',
    component: () => import('../pages/AccountPage.vue'),
    meta: {
      title: 'Mon compte',
      private: true
    }
  },
  // ==================== PARCOURS DE RÉVISION ADAPTATIVE ====================
  {
    path: '/guided-revision/start/:sessionId',
    name: 'guided-revision-start',
    component: () => import('../pages/GuidedRevisionStartPage.vue'),
    meta: {
      title: 'Parcours de révision guidé',
      private: true
    }
  },
  {
    path: '/guided-revision/:runId',
    name: 'guided-revision',
    component: () => import('../pages/GuidedRevisionPage.vue'),
    meta: {
      title: 'Ma révision',
      private: true
    }
  },
  // ==================== CATCH ====================
  {
    path: '/error-server',
    name: 'error.server',
    component: () => import('../pages/error/ErrorServerPage.vue'),
    meta: {
      title: 'Error'
    }
  },
  {
    path: '/:catchAll(.*)*',
    name: 'error.routing',
    component: () => import('../pages/error/ErrorRoutingPage.vue'),
    meta: {
      title: 'Error'
    }
  }
]

export default routes
