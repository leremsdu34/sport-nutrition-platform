# Sécurité et RGPD

Dernier module du calendrier : traitement serveur des demandes `privacy_requests` annoncé en
Phase 3, documents légaux, durées de conservation.

## Écrans

| Écran                                              | Contenu                                                                                              |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Inscription                                        | case obligatoire « J’accepte les conditions… », lien vers les textes                                 |
| Confidentialité et conditions (`/confidentialite`) | politique de confidentialité et conditions d’utilisation, lisibles connecté ou non                   |
| Acceptation (avant l’app)                          | comptes sans acceptation de la version courante : textes + « J’accepte et je continue »              |
| Profil → Mes données                               | ce que Tandem garde, export JSON, historique des accords, déconnexion partout, suppression du compte |
| Paramètres → Confidentialité                       | lien « Exporter ou supprimer mes données »                                                           |

## Règles

- Export : fichier `tandem-mes-donnees-AAAA-MM-JJ.json` (format 1 : `account`, `tables`, `files`),
  téléchargé sur le web, feuille de partage sur mobile ; 5 par jour.
- Suppression : mot de passe + phrase `SUPPRIMER`, effet immédiat et définitif, rappels du
  téléphone effacés, retour à l’écran de connexion.
- Changer le fond des textes légaux = monter `LEGAL_DOCUMENT_VERSION` : chacun les accepte de
  nouveau à la prochaine ouverture.
- Durées de conservation : `docs/security/registre.md`.
