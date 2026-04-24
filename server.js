import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { ImapFlow } from 'imapflow';
import NodeCache from 'node-cache';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Cache pour éviter trop de requêtes IMAP (TTL: 60 secondes)
const cache = new NodeCache({ stdTTL: 60 });

// Middleware
app.use(cors({
  origin: ['https://harvey13.github.io', 'http://localhost:3000', 'http://localhost:5173'],
  credentials: true
}));
app.use(express.json());

// Health check
app.get('/', (req, res) => {
  res.json({ 
    status: 'OK', 
    service: 'Orbix Tuta Proxy',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// Route principale: récupérer le nombre de mails non lus
app.post('/api/unread', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json({ 
        error: 'Email et mot de passe requis',
        code: 'MISSING_CREDENTIALS'
      });
    }

    // Vérifier le cache d'abord
    const cacheKey = `unread_${email}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      console.log(`📦 Cache hit pour ${email}: ${cached} mails`);
      return res.json({ unread: cached, fromCache: true });
    }

    // Connexion IMAP à Tuta
    const unreadCount = await fetchTutaUnreadCount(email, password);
    
    // Mettre en cache
    cache.set(cacheKey, unreadCount);

    console.log(`✅ ${email}: ${unreadCount} mails non lus`);
    res.json({ 
      unread: unreadCount, 
      fromCache: false,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('❌ Erreur:', error.message);
    res.status(500).json({ 
      error: 'Erreur de connexion à Tuta',
      details: error.message,
      code: 'IMAP_ERROR'
    });
  }
});

// Fonction de connexion IMAP
async function fetchTutaUnreadCount(email, password) {
  const client = new ImapFlow({
    host: 'imap.tutanota.com',
    port: 993,
    secure: true,
    auth: {
      user: email,
      pass: password
    },
    logger: false // Désactiver les logs verbeux
  });

  try {
    await client.connect();
    
    // Ouvrir la boîte de réception
    await client.mailboxOpen('INBOX');
    
    // Compter les mails non lus
    const unreadCount = await client.fetchOne('UNSEEN', { source: false });
    
    await client.logout();
    
    // Retourner le nombre (ou 0 si undefined)
    return unreadCount?.exists || 0;
    
  } catch (error) {
    await client.logout().catch(() => {});
    throw error;
  }
}

// Démarrage du serveur
app.listen(PORT, () => {
  console.log(`🚀 Orbix Proxy running on port ${PORT}`);
  console.log(`📍 Health check: http://localhost:${PORT}/`);
});