// =====================================================================================================================
// FOOTBALL MANAGER - LA CARRIÈRE  (Enhanced Edition)
// =====================================================================================================================
const Game = {
    state: {
        currentScreen: 'welcome',
        season: 1,
        division: 4,
        myClub: null,
        coachStyle: null,
        budget: 50000,
        morale: 70,
        boardConfidence: 60, // 0-100
        seasonObjective: null,
        team: { attack: 50, midfield: 50, defense: 50, overall: 50 },
        league: [],
        allDivisions: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [], 8: [] },
        fixtures: [],
        currentMatch: null,
        matchTime: 0,
        matchInterval: null,
        matchScore: { home: 0, away: 0 },
        matchEvents: [],
        matchTacticsAvailable: true,
        autoMode: false,
        matchInjuries: [], // injuries occurring this match
        topScorers: [], // league-wide top scorers {name, team, goals}
        transferMarket: [], // available players to buy
        form: [],
        shop: [
            { id: 'atk_training', name: 'Entraînement Attaque', cost: 15000, effect: { attack: 3, morale: 3 }, description: '+3 ATK, +3 Moral' },
            { id: 'mid_training', name: 'Entraînement Milieu', cost: 15000, effect: { midfield: 3, morale: 3 }, description: '+3 MID, +3 Moral' },
            { id: 'def_training', name: 'Entraînement Défense', cost: 15000, effect: { defense: 3, morale: 3 }, description: '+3 DEF, +3 Moral' },
            { id: 'youth_academy', name: 'Académie Jeunes', cost: 30000, effect: { attack: 1, midfield: 1, defense: 1 }, description: '+1 partout (long terme)' },
            { id: 'medical', name: 'Centre Médical', cost: 20000, effect: { morale: 8 }, description: '+8 Moral, -30% blessures' },
            { id: 'stadium', name: 'Agrandir Stade', cost: 40000, effect: { budget: 8000 }, description: '+8000€/match de revenus' }
        ],
        stadiumLevel: 1,
        medicalLevel: 1
    },

    // =====================================================================================================================
    // CORE
    // =====================================================================================================================
initGame() {
	        this.loadGameState();
	        if (this.state.myClub) {
	            this.showScreen('dashboard');
	            this.renderDashboard();
	        } else {
	            this.showScreen('welcome');
                // Clear old save if we're on welcome (fresh start)
                localStorage.removeItem('footballManagerGame');
	            this.renderWelcomeScreen();
	        }
	        this.setupEventListeners();
	    },

    saveGameState() {
        localStorage.setItem('footballManagerGame', JSON.stringify(this.state));
    },

    loadGameState() {
        const saved = localStorage.getItem('footballManagerGame');
        if (saved) {
            this.state = JSON.parse(saved);
            
            // MIGRATION 1 : S'assurer que les 8 divisions existent
            if (this.state.allDivisions) {
                for (let d = 1; d <= 8; d++) {
                    if (!this.state.allDivisions[d]) {
                        this.state.allDivisions[d] = [];
                    }
                }
                
                // MIGRATION 2 : Remplir les divisions vides si besoin (anciennes sauvegardes à 4 divisions)
                const targetSizes = { 1: 16, 2: 16, 3: 16, 4: 16, 5: 16, 6: 16, 7: 16, 8: 16 };
                for (let d = 1; d <= 8; d++) {
                    if (this.state.allDivisions[d].length < targetSizes[d]) {
                        const currentSize = this.state.allDivisions[d].length;
                        for (let i = currentSize; i < targetSizes[d]; i++) {
                            const baseRating = this.randomBaseRatingForDivision(d);
                            const newTeam = this.buildTeam(this.generateRandomClubName(), baseRating);
                            this.state.allDivisions[d].push(newTeam);
                        }
                    }
                    // Si trop d'équipes, couper
                    if (this.state.allDivisions[d].length > targetSizes[d]) {
                        this.state.allDivisions[d] = this.state.allDivisions[d].slice(0, targetSizes[d]);
                    }
                }
            }

            // MIGRATION 3 : Générer la Coupe Nationale si elle n'existe pas dans la save
            if (!this.state.cup || !this.state.cup.rounds) {
                this.generateNationalCup();
            }

            // Rafraîchir les références pour le club du joueur
            if (this.state.myClub) {
                this.state.league = this.state.allDivisions[this.state.division] || [];
                this.state.myClub = this.state.league.find(t => t.name === this.state.myClub.name) || this.state.myClub;
                this.recalcTeamStats();
            }
        }
    },

    showScreen(screenId) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.getElementById(`screen-${screenId}`).classList.add('active');
        this.state.currentScreen = screenId;
        this.saveGameState();
    },

    // =====================================================================================================================
    // NAME GENERATION
    // =====================================================================================================================
    firstNames: ['Marco','Luca','Andrea','Diego','Carlos','Antonio','Pablo','Sergio','Rafael','Javier','Mateo','Nicolas','Thomas','Leon','Felix','Hugo','Maxime','Romain','Anton','Bruno','Victor','Emil','Ivan','Yanis','Karim','Adam','Noah','Liam','Ethan','Omar','Sami','Théo','Enzo','Raphaël','Gabriel','Arthur','Louis','Jules','Paul','Alex'],
    lastNames: ['Rossi','Marino','Costa','Silva','Santos','Diaz','Garcia','Lopez','Martinez','Fernandez','Ruiz','Romano','Bianchi','Conti','Greco','Ferrari','Moreau','Dubois','Laurent','Mercier','Lefevre','Bonnet','Garnier','Rousseau','Vidal','Faure','Klein','Müller','Schmidt','Weber','Novak','Horak','Volkov','Petrov','Ivanov','Kowalski','Nowak','Lefebvre','Mathieu','Roux'],

    randomPlayerName() {
        const f = this.firstNames[Math.floor(Math.random() * this.firstNames.length)];
        const l = this.lastNames[Math.floor(Math.random() * this.lastNames.length)];
        return `${f} ${l}`;
    },

    // =====================================================================================================================
    // SQUAD GENERATION — each team has a roster of named players
    // =====================================================================================================================
    generateSquad(baseRating) {
        const squad = [];
        const RATING_FLOOR = 20; // plancher bas pour laisser les équipes très faibles (bas de D8) avoir un vrai écart entre elles
        const positions = ['GK','DEF','DEF','DEF','DEF','MID','MID','MID','MID','FWD','FWD'];
        for (let i = 0; i < positions.length; i++) {
            const pos = positions[i];
            let variation = Math.floor(Math.random() * 12) - 6;
            let rating = Math.max(RATING_FLOOR, Math.min(95, baseRating + variation));
            const age = Math.floor(Math.random() * 18) + 17; // 17-34
            // young players have potential to grow; older decline
            let potential = rating;
            if (age < 23) potential = Math.min(95, rating + Math.floor(Math.random() * 10) + 3);
            else if (age > 30) potential = Math.max(RATING_FLOOR, rating - Math.floor(Math.random() * 5));
            else potential = rating + Math.floor(Math.random() * 4) - 1;

            squad.push({
                id: 'p_' + Math.random().toString(36).substring(2, 11),
                name: this.randomPlayerName(),
                position: pos,
                rating: rating,
                potential: potential,
                age: age,
                goals: 0,
                injured: 0, // weeks remaining injured (0 = healthy)
                value: this.calcPlayerValue(rating, age, pos),
                starter: true
            });
        }
        // a few substitutes (weaker)
        for (let i = 0; i < 5; i++) {
            const pos = ['DEF','MID','FWD','GK','MID'][i];
            let rating = Math.max(RATING_FLOOR, baseRating - 6 + Math.floor(Math.random() * 8) - 4);
            const age = Math.floor(Math.random() * 18) + 17;
            squad.push({
                id: 'p_' + Math.random().toString(36).substring(2, 11),
                name: this.randomPlayerName(),
                position: pos,
                rating: rating,
                potential: rating,
                age: age,
                goals: 0,
                injured: 0,
                value: this.calcPlayerValue(rating, age, pos),
                starter: false
            });
        }
        return squad;
    },

    calcPlayerValue(rating, age, pos) {
        let base = Math.pow(rating / 10, 3) * 50000; // rating^3 scaling
        if (age < 23) base *= 1.4;
        else if (age > 30) base *= 0.6;
        else if (age > 33) base *= 0.35;
        if (pos === 'FWD') base *= 1.2;
        if (pos === 'GK') base *= 0.85;
        return Math.round(base / 1000) * 1000;
    },

    // Recalculate team stats from squad starters
    recalcTeamStats() {
        const club = this.state.myClub;
        if (!club || !club.squad) return;
        const starters = club.squad.filter(p => p.starter && p.injured === 0);
        if (starters.length === 0) return;
        const atk = starters.filter(p => p.position === 'FWD');
        const mid = starters.filter(p => p.position === 'MID');
        const def = starters.filter(p => p.position === 'DEF');
        const gk = starters.filter(p => p.position === 'GK');

        let atkAvg = atk.length ? atk.reduce((s,p)=>s+p.rating,0)/atk.length : 45;
        let midAvg = mid.length ? mid.reduce((s,p)=>s+p.rating,0)/mid.length : 45;
        let defAvg = def.length ? def.reduce((s,p)=>s+p.rating,0)/def.length : 45;
        if (gk.length) defAvg = (defAvg + gk[0].rating) / 2;

        club.attack = Math.round(atkAvg);
        club.midfield = Math.round(midAvg);
        club.defense = Math.round(defAvg);
        club.overall = Math.round((club.attack + club.midfield + club.defense) / 3);
        this.state.team = { attack: club.attack, midfield: club.midfield, defense: club.defense, overall: club.overall };
    },

    // =====================================================================================================================
    // LEAGUE GENERATION
    // =====================================================================================================================
    // Donne une note de base aléatoire pour une division donnée, avec un VRAI écart
    // entre la pire et la meilleure équipe de la division (pas juste un petit bruit de ±2).
    // Centre par division : D1=83 ... D8=34 (pas de 7), avec un étalement de ±10 autour.
    randomBaseRatingForDivision(d) {
        const center = 90 - (d * 7);
        const spread = 10;
        return center + Math.floor(Math.random() * (spread * 2 + 1)) - spread;
    },

    generateRandomClubName() {
        const prefixes = ['FC','AS','US','Sporting','Olympique','Real','Red Star'];
        const suffixes = ['United','City','Rovers','Star','Club','Athletic'];
        const nouns = ['Lions','Dragons','Falcons','Titans','Phoenix','Dynamo','Galaxy'];
        return `${prefixes[Math.floor(Math.random()*prefixes.length)]} ${nouns[Math.floor(Math.random()*nouns.length)]} ${suffixes[Math.floor(Math.random()*suffixes.length)]}`;
    },

    generateLeagueTeams() {
        const prefixes = ['FC','AS','US','Sporting','Olympique','Real','Red Star', 'Dynamo', 'Atletico', 'Inter', 'Racing'];
        const suffixes = ['United','City','Rovers','Star','Club','Athletic', 'Wanderers', 'Boys', 'Elite'];
        
        this.state.allDivisions = {1:[],2:[],3:[],4:[],5:[],6:[],7:[],8:[]};
        
        // Création des 128 équipes réparties dans 8 divisions
        for (let d = 1; d <= 8; d++) {
            for (let i = 0; i < 16; i++) {
                const name = `${prefixes[Math.floor(Math.random()*prefixes.length)]} ${this.randomPlayerName().split(' ')[1]} ${suffixes[Math.floor(Math.random()*suffixes.length)]}`;
                // Chaque équipe de la division a une note aléatoire, de la plus faible à la meilleure
                const baseRating = this.randomBaseRatingForDivision(d);
                this.state.allDivisions[d].push(this.buildTeam(name, baseRating));
            }
        }
    },

    buildTeam(name, baseRating) {
        const squad = this.generateSquad(baseRating);
        const starters = squad.filter(p => p.starter);
        const atk = starters.filter(p=>p.position==='FWD');
        const mid = starters.filter(p=>p.position==='MID');
        const def = starters.filter(p=>p.position==='DEF');
        const gk = starters.filter(p=>p.position==='GK');
        let atkR = atk.length?atk.reduce((s,p)=>s+p.rating,0)/atk.length:baseRating;
        let midR = mid.length?mid.reduce((s,p)=>s+p.rating,0)/mid.length:baseRating;
        let defR = def.length?def.reduce((s,p)=>s+p.rating,0)/def.length:baseRating;
        if (gk.length) defR = (defR + gk[0].rating)/2;
        return {
            name, badge: name.substring(0,2).toUpperCase(), squad,
            attack: Math.round(atkR), midfield: Math.round(midR), defense: Math.round(defR),
            overall: Math.round((atkR+midR+defR)/3),
            points:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0,goalDiff:0
        };
    },

    setupPlayerClub(clubName, coachStyle, startingDiv = 8) {
        this.generateLeagueTeams();

        // Le joueur commence TOUJOURS avec un niveau de Division 8 (base 32)
        let baseRating = 32; 
        let initialBudget = 50000;
        let initialMorale = 70;

        if (coachStyle === 'tactician') baseRating += 3;
        else if (coachStyle === 'financial') initialBudget += 30000;
        else if (coachStyle === 'motivator') initialMorale = 85;

        const squad = this.generateSquad(baseRating);
        // Ajout de la carte blanche : Condition physique
        squad.forEach(p => p.condition = 100); 

        this.state.myClub = {
            name: clubName,
            badge: clubName.substring(0,2).toUpperCase(),
            squad: squad,
            attack: baseRating, midfield: baseRating, defense: baseRating, overall: baseRating,
            points:0, wins:0, draws:0, losses:0, goalsFor:0, goalsAgainst:0, goalDiff:0,
            form: [],
            tacticianBonus: coachStyle === 'tactician' ? 0.15 : 0,
            financialBonus: coachStyle === 'financial' ? 0.25 : 0,
            motivatorBonus: coachStyle === 'motivator' ? 0.12 : 0
        };
        
        this.state.coachStyle = coachStyle;
        this.state.budget = initialBudget;
        this.state.morale = initialMorale;
        this.state.boardConfidence = 60;
        this.state.division = parseInt(startingDiv);
        this.recalcTeamStats();

        // Insère le club dans la division choisie en remplaçant l'équipe la plus faible
        const targetDiv = this.state.allDivisions[this.state.division];
        const weakestIdx = targetDiv.reduce((mi,t,idx,arr)=> t.overall<arr[mi].overall?idx:mi, 0);
        targetDiv[weakestIdx] = this.state.myClub;
        this.state.league = this.state.allDivisions[this.state.division];

        this.setSeasonObjective();
        this.generateTransferMarket();
        this.generateNationalCup();
        this.state.topScorers = [];
    },

    setSeasonObjective() {
        const div = this.state.division;
        if (div === 1) this.state.seasonObjective = { target: 'top5', desc: 'Terminer dans le Top 5 (D1)', confidenceBase: 50 };
        else if (div <= 3) this.state.seasonObjective = { target: 'top3', desc: 'Terminer dans le Top 3 (Promotion)', confidenceBase: 55 };
        else this.state.seasonObjective = { target: 'top3', desc: 'Terminer dans le Top 3 (Montée)', confidenceBase: 55 };
    },

    generateTransferMarket() {
        this.state.transferMarket = [];
        const baseRatings = { 1: 70, 2: 63, 3: 56, 4: 50, 5: 45, 6: 40, 7: 36, 8: 32 };
        const baseRating = baseRatings[this.state.division] || 45;
        for (let i = 0; i < 12; i++) {
            const rating = baseRating + Math.floor(Math.random()*12) - 4;
            const age = Math.floor(Math.random()*18) + 17;
            const pos = ['GK','DEF','DEF','MID','MID','FWD'][Math.floor(Math.random()*6)];
            const player = {
                id: 'tm_' + Math.random().toString(36).substring(2,11),
                name: this.randomPlayerName(),
                position: pos,
                rating: rating,
                potential: age < 23 ? Math.min(95, rating + Math.floor(Math.random()*10)+3) : rating,
                age: age,
                value: this.calcPlayerValue(rating, age, pos),
                askingPrice: Math.round(this.calcPlayerValue(rating, age, pos) * 1.3 / 1000) * 1000
            };
            this.state.transferMarket.push(player);
        }
    },

    // =====================================================================================================================
    // NATIONAL CUP — all teams from all divisions, single elimination
    // =====================================================================================================================
    // Cup structure: 64 teams → rounds of 64, 32, 16, 8 (QF), 4 (SF), 2 (F)
    // We have 60 teams (10+12+18+20). We pad to 64 with 4 "byes" for the player.
    // Remplace ton ancienne fonction generateNationalCup() par celle-ci
    generateNationalCup() {
        this.state.cup = {
            currentRound: 128,
            rounds: {
                128: this.createMatchupsForRound(128) // Utilisez 'rounds' au lieu de 'matchups'
            },
            history: [],
            winner: null,
            myEliminated: false
        };
    },

    // Nouvelle fonction pour créer les matchs d'un tour spécifique
    createMatchupsForRound(round) {
        const teams = this.getRemainingCupTeams(round);
        let matchups = [];
        for (let i = 0; i < teams.length; i += 2) {
            // Ajout d'un objet match complet avec la propriété 'played'
            matchups.push({ 
                home: teams[i], 
                away: teams[i+1] || { name: 'BYE', isBye: true }, // Gestion des impairs
                played: false, 
                score: null 
            });
        }
        return matchups;
    },

    getRemainingCupTeams(round) {
        // Si nous sommes au premier tour, on récupère toutes les équipes de toutes les divisions
        if (round === 128) {
            let allTeams = [];
            for (let d = 1; d <= 8; d++) {
                allTeams = allTeams.concat(this.state.allDivisions[d]);
            }
            return allTeams;
        }
        // Pour les tours suivants, la logique devrait s'appuyer sur les vainqueurs du tour précédent
        // Vous devrez adapter cette partie selon votre structure de données "cup"
        return []; 
    },

    // Appelle ceci dans ta fonction qui passe au match suivant (dans la boucle de saison)
    checkCupProgression() {
        // Si tous les matchs du tour actuel sont joués, génère le suivant
        if (this.state.cup.matchups.every(m => m.played)) {
            const nextRound = this.state.cup.currentRound / 2;
            if (nextRound >= 1) {
                this.state.cup.currentRound = nextRound;
                this.state.cup.matchups = this.createMatchupsForRound(nextRound);
            }
        }
    },

    // Find player's next cup match in the current round (returns null if none / eliminated / round not ready)
    getNextCupMatch(round) {
        const targetRound = round || (this.state.cup ? this.state.cup.currentRound : null);

        if (!this.state.cup || !this.state.cup.rounds || !targetRound) {
            return null;
        }

        if (!this.state.cup.rounds[targetRound]) {
            return null;
        }

        // Return the SPECIFIC match involving the player, not the whole round
        const myName = this.state.myClub.name;
        const matches = this.state.cup.rounds[targetRound];
        const myMatch = matches.find(m => !m.played && (m.home.name === myName || m.away.name === myName));
        return myMatch || null;
    },

    // Is the cup finished?
    isCupFinished() {
        if (!this.state.cup) return true;
        return this.state.cup.winner !== null;
    },

    cupRoundLabel(round) {
        return round===2?'Finale':round===4?'Demi-finales':round===8?'Quarts de finale':round===16?'Huitièmes':round===32?'32es de finale':round===64?'64es de finale':'128es de finale';
    },

    // After a cup match is played by the player, mark it, then resolve the rest of the round
    progressCupRound(playerMatchResult) {
        if (!this.state.cup) return;
        const round = this.state.cup.currentRound;
        const matches = this.state.cup.rounds[round];

        // Mark player's match as played in the round data
        const myName = this.state.myClub.name;
        matches.forEach(m => {
            if ((m.home.name === myName || m.away.name === myName) && !m.played) {
                m.played = true;
                // Copy winner/score from currentMatch if set
                const cm = this.state.currentMatch;
                if (cm && cm.winner) {
                    m.winner = cm.winner;
                    m.score = cm.score;
                }
            }
        });

        this.resolveCupRound(round);
    },

    // Simule les matchs IA restants d'un tour de coupe, construit le tour suivant,
    // et détecte la fin de la compétition. Fonctionne QUE le joueur soit encore en lice
    // ou déjà éliminé — c'est ce qui permet à la coupe de continuer à se jouer sans lui.
    resolveCupRound(round) {
        const cup = this.state.cup;
        const matches = cup.rounds[round];
        if (!matches) return;
        const myName = this.state.myClub.name;

        // Simulate remaining unplayed matches
        matches.forEach(m => {
            if (m.played) return;
            if (m.home.isBye || m.away.isBye) {
                // auto-advance non-bye team
                const winner = m.home.isBye ? m.away : m.home;
                m.played = true;
                m.score = 'BYE';
                m.winner = winner;
                return;
            }
            // Simulate AI vs AI
            const homeT = this.findTeamAnywhere(m.home.name);
            const awayT = this.findTeamAnywhere(m.away.name);
            if (!homeT || !awayT) { m.played = true; m.winner = m.home; return; }
            const sim = this.simulateAIMatch(homeT, awayT);
            m.played = true;
            m.score = `${sim.homeGoals}-${sim.awayGoals}`;
            m.winner = sim.homeGoals >= sim.awayGoals ? m.home : m.away; // draws → home wins (simplification) — or replay
            if (sim.homeGoals === sim.awayGoals) {
                // penalty shootout: 50/50
                m.winner = Math.random() < 0.5 ? m.home : m.away;
                m.score += ' (tab)';
            }
        });

        // Check if player was eliminated (uniquement si le joueur avait un match ce tour-ci)
        const playerMatch = matches.find(m => m.home.name === myName || m.away.name === myName);
        if (playerMatch && !cup.myEliminated) {
            if (playerMatch.winner.name !== myName) {
                cup.myEliminated = true;
                cup.history.push(`Éliminé en ${this.cupRoundLabel(round)}`);
            } else {
                cup.history.push(`Qualifié après les ${this.cupRoundLabel(round)}`);
            }
        }

        // Build next round
        const winners = matches.map(m => m.winner).filter(w => w && !w.isBye);
        const nextRoundSize = round / 2;
        const nextRound = [];
        for (let i = 0; i < winners.length; i += 2) {
            if (winners[i+1]) {
                nextRound.push({ home: winners[i], away: winners[i+1], played:false, score:null, competition:'cup', round: nextRoundSize });
            }
        }
        cup.rounds[nextRoundSize] = nextRound;
        cup.currentRound = nextRoundSize;

        // If final just played
        if (round === 2) {
            const finalMatch = matches[0];
            cup.winner = finalMatch.winner.name;
        }
    },

    findTeamAnywhere(name) {
        for (let d = 1; d <= 8; d++) {
            if (!this.state.allDivisions[d]) continue;
            const t = this.state.allDivisions[d].find(x => x.name === name);
            if (t) return t;
        }
        return null;
    },

    // =====================================================================================================================
    // FIXTURES
    // =====================================================================================================================
    generateFixtures() {
        this.state.fixtures = [];
        const teams = [...this.state.league];
        const n = teams.length;

        // Round-robin first leg
        const teamsRR = [...teams];
        for (let round = 0; round < n - 1; round++) {
            const rf = [];
            for (let i = 0; i < n/2; i++) {
                rf.push({ home: teamsRR[i], away: teamsRR[n-1-i], played:false, score:null });
            }
            // rotate
            const last = teamsRR.pop();
            teamsRR.splice(1, 0, last);
            this.state.fixtures.push(rf);
        }
        // Second leg (reverse home/away)
        const half = this.state.fixtures.length;
        for (let r = 0; r < half; r++) {
            const rf = this.state.fixtures[r].map(m => ({ home: m.away, away: m.home, played:false, score:null }));
            this.state.fixtures.push(rf);
        }
        // shuffle round order
        this.state.fixtures.sort(() => Math.random() - 0.5);

        this.state.league.forEach(t => {
            t.points=0;t.wins=0;t.draws=0;t.losses=0;t.goalsFor=0;t.goalsAgainst=0;t.goalDiff=0;
            if (t.squad) t.squad.forEach(p => p.goals = 0);
        });
        this.state.myClub.form = [];
        this.state.topScorers = [];
    },

    // =====================================================================================================================
    // MATCH FLOW
    // =====================================================================================================================
    advanceToNextMatch() {
        // Si le joueur n'a plus de match à jouer dans la coupe (éliminé, ou cas particulier
        // d'exempt) mais que la coupe n'est pas terminée, on simule le tour en cours en
        // arrière-plan (IA vs IA) pour qu'elle continue à se jouer sans lui, un tour à la fois.
        if (this.state.cup && !this.isCupFinished() && !this.getNextCupMatch()) {
            this.resolveCupRound(this.state.cup.currentRound);
        }

        const cupMatch = this.getNextCupMatch(); // getNextCupMatch now returns single match or null
        
        const allLeaguePlayed = this.state.fixtures.length > 0 && this.state.fixtures.every(r => r.every(m => m.played));

        if (cupMatch && !allLeaguePlayed) {
            // Play cup match before the next league match (alternate)
            const cupRound = this.state.cup.currentRound;
            this.state.currentMatch = {
                home: cupMatch.home,
                away: cupMatch.away,
                played: cupMatch.played,
                score: cupMatch.score,
                fixtureRoundIndex: -1,
                matchIndexInRound: -1,
                competition: 'cup',
                cupRound: cupRound
            };
        } else if (!allLeaguePlayed) {
            // Find next league match
            let nextMatch=null, fi=-1, mi=-1;
            for (let i=0;i<this.state.fixtures.length;i++){
                for (let j=0;j<this.state.fixtures[i].length;j++){
                    const m=this.state.fixtures[i][j];
                    if(!m.played && (m.home.name===this.state.myClub.name||m.away.name===this.state.myClub.name)){
                        nextMatch=m;fi=i;mi=j;break;
                    }
                }
                if(nextMatch)break;
            }
            if (!nextMatch) { this.endSeason(); return; }
            this.state.currentMatch = { home: nextMatch.home, away: nextMatch.away, played: false, score: null, fixtureRoundIndex: fi, matchIndexInRound: mi, competition: 'league' };
        } else {
            this.endSeason();
            return;
        }

        // Heal injuries
        if (this.state.myClub.squad) {
            this.state.myClub.squad.forEach(p => { if (p.injured > 0) p.injured--; });
        }

        this.state.matchTime = 0;
        this.state.matchScore = { home:0, away:0 };
        this.state.matchEvents = [];
        this.state.matchTacticsAvailable = true;
        this.state.autoMode = false;
        this.state.matchInjuries = [];
        this.state.myClub.tacticalBonus = 0;
        this.state._matchRandomFactor = null;
        this.state._tacticalState = { atkBonus: 0, defBonus: 0 };
        this.state._tacticalWindowTriggered = { 15: false, 30: false, 45: false, 60: false, 75: false, 85: false };
        this.state._halftimeAnnounced = false;
        this.state._matchFinished = false;
        this.recalcTeamStats();

        this.showScreen('match');
        this.renderMatchScreen();
        // Ne pas démarrer automatiquement : le joueur clique sur "▶ Lancer" ou "⏩ Mode Auto"
    },

    // Pick a random scorer from a team's forward/mid players
    pickScorer(teamObj) {
        if (!teamObj.squad) return null;
        const candidates = teamObj.squad.filter(p => (p.position==='FWD'||p.position==='MID') && p.starter && p.injured===0);
        if (candidates.length === 0) return null;
        // weight by rating
        const weighted = [];
        candidates.forEach(p => { const w = Math.max(1, Math.round(p.rating/10)); for(let i=0;i<w;i++) weighted.push(p); });
        return weighted[Math.floor(Math.random()*weighted.length)];
    },

    registerGoalScorer(teamObj, playerObj) {
        if (!playerObj) return '';
        playerObj.goals++;
        // Update top scorers
        let entry = this.state.topScorers.find(e => e.name === playerObj.name && e.team === teamObj.name);
        if (!entry) {
            this.state.topScorers.push({ name: playerObj.name, team: teamObj.name, goals: 1, position: playerObj.position });
        } else {
            entry.goals++;
        }
        return playerObj.name;
    },

    // =====================================================================================================================
    // MATCH ENGINE — modèle réaliste basé sur des buts attendus (xG) par équipe
    // =====================================================================================================================
    // Calibré pour : ~2.7-2.9 buts/match en moyenne, ~20-25% de nuls entre équipes proches,
    // et des écarts de score qui reflètent VRAIMENT l'écart de niveau (pas de 6-1 aléatoire
    // entre deux équipes équivalentes, mais des scores larges probables si l'écart est énorme).
    computeGoalExpectancy(home, away) {
        // Puissance offensive : attaque + un peu de milieu (construction du jeu)
        const apHome = home.attack * 0.55 + home.midfield * 0.45;
        const apAway = away.attack * 0.55 + away.midfield * 0.45;
        // Solidité défensive : défense + un peu de milieu (récupération/pressing)
        const dpHome = home.defense * 0.8 + home.midfield * 0.2;
        const dpAway = away.defense * 0.8 + away.midfield * 0.2;

        // Écart attaque vs défense adverse, passé dans une sigmoïde : évite les
        // probabilités qui explosent avec les grosses valeurs, tout en donnant
        // un net avantage à l'équipe la plus forte.
        const scale = 14; // plus petit = plus sensible au moindre écart de niveau
        const factorHome = 1 / (1 + Math.exp(-(apHome - dpAway) / scale));
        const factorAway = 1 / (1 + Math.exp(-(apAway - dpHome) / scale));

        // baseGoals=1.35 => deux équipes égales marquent ~1.35 but chacune (2.7 au total),
        // proche de la moyenne réelle du football.
        const baseGoals = 1.35;
        const homeAdvantage = 1.12; // léger avantage du terrain
        const awayPenalty = 0.95;

        return {
            lambdaHome: baseGoals * 2 * factorHome * homeAdvantage,
            lambdaAway: baseGoals * 2 * factorAway * awayPenalty
        };
    },

    // Tirage façon Poisson (approximation par essais de Bernoulli répétés),
    // utile pour les simulations "instantanées" (matchs IA du reste du championnat)
    poissonSample(lambda) {
        const L = Math.exp(-Math.max(lambda, 0.0001));
        let k = 0, p = 1;
        do { k++; p *= Math.random(); } while (p > L);
        return k - 1;
    },

    simulateMatchBlock(minutes) {
        // Condition d'arrêt (sécurité si la fonction est rappelée après la fin)
        if (this.state.matchTime >= 90) {
            this.finishMatch();
            return;
        }

        this.state.matchTime += minutes;
        // Cap at 90
        if (this.state.matchTime > 90) this.state.matchTime = 90;
        const mt = this.state.matchTime;
        
        const home = this.state.currentMatch.home;
        const away = this.state.currentMatch.away;
        const isMyHome = home.name === this.state.myClub.name;

        // Buts attendus (xG) sur 90 minutes pour chaque équipe, à partir du modèle réaliste
        const { lambdaHome, lambdaAway } = this.computeGoalExpectancy(home, away);

        // Petite variance globale au match (forme du jour, conditions...), modérée
        // pour ne pas écraser l'effet du niveau des équipes.
        if (!this.state._matchRandomFactor) {
            this.state._matchRandomFactor = 0.85 + Math.random() * 0.3; // 0.85 - 1.15
        }
        const rf = this.state._matchRandomFactor;

        // Morale effect
        let moraleMultiplier = 1.0;
        if (this.state.morale >= 80) moraleMultiplier = 1.12;
        else if (this.state.morale <= 30) moraleMultiplier = 0.90;
        
        // Tactical bonus
        const ts = this.state._tacticalState || { atkBonus: 0, defBonus: 0 };
        let tactBonusHome = 0, tactBonusAway = 0;
        if (isMyHome) { tactBonusHome = ts.atkBonus; tactBonusAway = ts.defBonus; }
        else { tactBonusAway = ts.atkBonus; tactBonusHome = ts.defBonus; }

        // Probabilité de but pour CE bloc de `minutes` minutes :
        // on répartit le total attendu (lambda) uniformément sur 90 minutes.
        const hp = (lambdaHome / 90) * minutes * rf * (1 + tactBonusHome) * (isMyHome ? moraleMultiplier : 1.0);
        const ap = (lambdaAway / 90) * minutes * rf * (1 + tactBonusAway) * (!isMyHome ? moraleMultiplier : 1.0);
        
        // ---- GOALS ----
        if (Math.random() < hp) {
            this.state.matchScore.home++;
            const scorer = this.pickScorer(home);
            const scorerName = this.registerGoalScorer(home, scorer);
            this.state.matchEvents.push(`${mt}' ⚽ BUT POUR ${home.name.toUpperCase()} !!! ${scorerName ? '(' + scorerName + ')' : ''}`);
            if (scorer && Math.random() < 0.03) { this.causeInjury(scorer, home); }
        }
        
        if (Math.random() < ap) {
            this.state.matchScore.away++;
            const scorer = this.pickScorer(away);
            const scorerName = this.registerGoalScorer(away, scorer);
            this.state.matchEvents.push(`${mt}' ⚽ BUT POUR ${away.name.toUpperCase()} !!! ${scorerName ? '(' + scorerName + ')' : ''}`);
            if (scorer && Math.random() < 0.03) { this.causeInjury(scorer, away); }
        }
        
        // ---- RICH EVENTS (beaucoup plus d'action !) ----
        // Multiple events per block possible
        const eventCount = Math.floor(Math.random() * 3); // 0-2 events per block
        for (let e = 0; e < eventCount; e++) {
            const r = Math.random();
            if (r < 0.18) {
                this.state.matchEvents.push(`${mt}' 🔥 Occasion énorme pour ${home.name} ! Le gardien s\'interpose de justesse !`);
            } else if (r < 0.30) {
                this.state.matchEvents.push(`${mt}' 💥 Frappe puissante de ${away.name}... ça passe juste à côté !`);
            } else if (r < 0.42) {
                this.state.matchEvents.push(`${mt}' 🧤 Arrêt réflexe du gardien de ${Math.random() < 0.5 ? home.name : away.name} !`);
            } else if (r < 0.52) {
                this.state.matchEvents.push(`${mt}' 📐 Centre tendu dans la surface... personne ne coupe !`);
            } else if (r < 0.62) {
                this.state.matchEvents.push(`${mt}' 🟨 Carton jaune pour ${Math.random() < 0.5 ? home.name : away.name}.`);
            } else if (r < 0.70) {
                this.state.matchEvents.push(`${mt}' 🚩 Hors-jeu ! L\'attaque de ${home.name} est stoppée.`);
            } else if (r < 0.78) {
                this.state.matchEvents.push(`${mt}' 🎯 Coup franc dangereux pour ${away.name} à 25 mètres...`);
            } else if (r < 0.85) {
                this.state.matchEvents.push(`${mt}' 🏃 Contre-attaque éclair de ${home.name} !`);
            } else if (r < 0.90) {
                this.state.matchEvents.push(`${mt}' 🔄 ${home.name} fait tourner le ballon, patience...`);
            } else if (r < 0.95) {
                this.state.matchEvents.push(`${mt}' 📊 Possession: ${home.name} ${55 + Math.floor(Math.random()*10)}% - ${away.name} ${45 - Math.floor(Math.random()*10)}%`);
            } else {
                this.state.matchEvents.push(`${mt}' 🗣️ Le public s\'impatiente, le rythme est trop lent !`);
            }
        }
        
        // ---- INJURY CHECK ----
        if (Math.random() < 0.01 * minutes) {
            const targetTeam = Math.random() < 0.5 ? home : away;
            const candidates = targetTeam.squad ? targetTeam.squad.filter(p => p.starter && p.injured === 0) : [];
            if (candidates.length > 0) {
                this.causeInjury(candidates[Math.floor(Math.random() * candidates.length)], targetTeam);
            }
        }
        
        // ---- TACTICAL WINDOWS ----
        const tacticalWindows = [15, 30, 45, 60, 75, 85];
        for (const tw of tacticalWindows) {
            if (mt >= tw && !this.state._tacticalWindowTriggered[tw] && this.state.matchInterval) {
                this.state._tacticalWindowTriggered[tw] = true;
                this.pauseMatchForTactics(mt);
                break;
            }
        }
        
        // ---- MI-TEMPS announcement ----
        if (mt >= 45 && mt < 48 && !this.state._halftimeAnnounced) {
            this.state._halftimeAnnounced = true;
            this.state.matchEvents.push(`\n⏸️ MI-TEMPS ! Score: ${this.state.matchScore.home} - ${this.state.matchScore.away}`);
        }

        this.renderMatchScreen();

        // Fin du match : on la déclenche tout de suite dans le même appel.
        // (Avant, on attendait un appel suivant à simulateMatchBlock pour terminer,
        // mais en mode manuel les boutons sont déjà désactivés à ce stade et
        // aucun nouvel appel n'arrivait jamais => match bloqué à la 90e minute.)
        if (this.state.matchTime >= 90) {
            this.finishMatch();
        }
    },

    finishMatch() {
        if (this.state._matchFinished) return;
        this.state._matchFinished = true;
        clearInterval(this.state.matchInterval);
        this.state.matchTime = 90;
        this.state.matchEvents.push(`\n⏰ C\'est terminé ! Score final : ${this.state.matchScore.home} - ${this.state.matchScore.away}`);
        this.renderMatchScreen();
        // Désactiver les boutons
        const btnNext = document.getElementById('btn-match-next');
        const btnAuto = document.getElementById('btn-match-auto');
        if (btnNext) btnNext.disabled = true;
        if (btnAuto) btnAuto.disabled = true;
        setTimeout(() => this.postMatchAnalysis(), 1500);
    },

    causeInjury(player, team) {
        const weeks = 1 + Math.floor(Math.random() * 3); // 1-3 weeks
        player.injured = weeks;
        this.state.matchInjuries.push({ name: player.name, team: team.name, weeks: weeks });
        this.state.matchEvents.push(`\n🚑 BLESSURE : ${player.name} (${team.name}) sort sur blessure ! Absent ${weeks} semaine(s).`);
        
        // If player was a starter for my club, promote a sub
        if (team.name === this.state.myClub.name && player.starter) {
            player.starter = false;
            const sub = this.state.myClub.squad.find(p => !p.starter && p.position === player.position && p.injured === 0);
            if (sub) {
                sub.starter = true;
                this.state.matchEvents.push(`↕ ${sub.name} entre en jeu pour remplacer ${player.name}.`);
            }
            this.recalcTeamStats();
        }
    },

    startMatchFlow() {
        clearInterval(this.state.matchInterval);
        // this.state.matchTime est déjà géré par advanceToNextMatch ou simulateMatchBlock
        
        // Simulation par blocs de 3 minutes
        this.state.matchInterval = setInterval(() => {
            this.simulateMatchBlock(3); // On avance de 3 minutes à chaque itération
        }, 600); // 600ms par bloc pour garder une vitesse agréable
    },

    pauseMatchForTactics(minute) {
        clearInterval(this.state.matchInterval);
        const panel = document.getElementById('match-tactical');
        panel.classList.add('active');
        panel.style.display = 'block';
        const diff = this.state.matchScore.home - this.state.matchScore.away;
        const isMyHome = this.state.currentMatch.home.name === this.state.myClub.name;
        const myScore = isMyHome ? this.state.matchScore.home : this.state.matchScore.away;
        const oppScore = isMyHome ? this.state.matchScore.away : this.state.matchScore.home;
        const myLead = isMyHome ? diff : -diff;
        
        let context = '';
        if (minute === 15) context = 'Début de match — comment abordez-vous la rencontre ?';
        else if (minute === 30) context = 'Le match se stabilise — ajustez votre stratégie.';
        else if (minute === 45) context = '⏸️ MI-TEMPS — discours aux vestiaires et ajustement tactique majeur.';
        else if (minute === 60) context = 'Reprise — l\'adversaire s\'adapte, réagissez !';
        else if (minute === 75) context = 'Dernier quart d\'heure — tout peut basculer !';
        else if (minute === 85) context = '⏱️ Fin de match imminente — choix décisif !';
        
        document.getElementById('tactical-situation').textContent = `${minute}e minute | Score: ${this.state.matchScore.home} - ${this.state.matchScore.away}. ${context}`;
        document.getElementById('tactical-choices').innerHTML = `
            <button class="btn btn-primary" data-choice="attack">🔥 Attaque Totale (+20% buts, -8% défense)</button>
            <button class="btn btn-secondary" data-choice="defense">🛡️ Béton (-15% buts adverses, -10% attaque)</button>
            <button class="btn btn-secondary" data-choice="press">🏃 Pressing Haut (+12% buts, fatigue -3 moral)</button>
            <button class="btn btn-secondary" data-choice="possession">🎯 Possession (+8% attaque, +5% défense)</button>
            <button class="btn btn-secondary" data-choice="counter">⚡ Contre-Attaque (+15% buts si mené, risqué si dominant)</button>
            <button class="btn btn-secondary" data-choice="morale">📣 Remobiliser (+8 moral, boost temporaire)</button>
        `;
        document.querySelectorAll('#tactical-choices .btn').forEach(b => {
            b.onclick = (e) => this.applyTacticalChoice(e.target.dataset.choice);
        });
    },

    applyTacticalChoice(choice) {
        const myTeam = this.state.myClub;
        const isMyHome = this.state.currentMatch.home.name === myTeam.name;
        const diff = this.state.matchScore.home - this.state.matchScore.away;
        const myLead = isMyHome ? diff : -diff;
        
        // Accumulate tactical bonus instead of replacing (stacking effects!)
        let atkBonus = 0, defBonus = 0, moraleBonus = 0;
        
        switch (choice) {
            case 'attack':
                atkBonus = 0.20; defBonus = -0.08;
                this.state.matchEvents.push('\n🔥 ATTAQUE TOTALE : On pousse vers l\'avant !');
                break;
            case 'defense':
                atkBonus = -0.10; defBonus = -0.15;
                this.state.matchEvents.push('\n🛡️ BÉTON : Priorité à la solidité défensive.');
                break;
            case 'press':
                atkBonus = 0.12;
                this.state.morale = Math.max(20, this.state.morale - 3);
                this.state.matchEvents.push('\n🏃 PRESSING HAUT : On étouffe l\'adversaire ! (-3 moral)');
                break;
            case 'possession':
                atkBonus = 0.08; defBonus = -0.05;
                this.state.matchEvents.push('\n🎯 POSSESSION : On contrôle le tempo.');
                break;
            case 'counter':
                if (myLead < -1) atkBonus = 0.15; // trailing by 2+ goals
                else if (myLead < 0) atkBonus = 0.08;
                else atkBonus = -0.05; // risky if already leading
                this.state.matchEvents.push('\n⚡ CONTRE-ATTAQUE : Rapide vers l\'avant !');
                break;
            case 'morale':
                moraleBonus = 8;
                atkBonus = 0.04;
                this.state.morale = Math.min(100, this.state.morale + 8);
                this.state.matchEvents.push('\n📣 REMOBILISATION : L\'équipe retrouve de l\'énergie ! (+8 moral)');
                break;
        }
        
        // Tactician coach amplifies bonuses by 20%
        const amplify = 1 + (myTeam.tacticianBonus || 0);
        atkBonus *= amplify;
        defBonus *= amplify;
        
        // Store as compound tactical state (multiple choices stack)
        if (!this.state._tacticalState) {
            this.state._tacticalState = { atkBonus: 0, defBonus: 0 };
        }
        this.state._tacticalState.atkBonus += atkBonus;
        this.state._tacticalState.defBonus += defBonus;
        // Clamp bonuses
        this.state._tacticalState.atkBonus = Math.max(-0.25, Math.min(0.40, this.state._tacticalState.atkBonus));
        this.state._tacticalState.defBonus = Math.max(-0.30, Math.min(0.25, this.state._tacticalState.defBonus));
        
        if (moraleBonus) {
            this.state.morale = Math.min(100, this.state.morale + moraleBonus);
        }
        
        const panel = document.getElementById('match-tactical');
        panel.classList.remove('active');
        panel.style.display = 'none';
        this.renderMatchScreen();
        
        // Resume in the mode that was active before the pause
        if (this.state.autoMode) {
            this.startMatchFlow();
        } else {
            // Manual mode : réactiver les boutons pour que le joueur puisse continuer
            const btnNext = document.getElementById('btn-match-next');
            const btnAuto = document.getElementById('btn-match-auto');
            if (btnNext && this.state.matchTime < 90) btnNext.disabled = false;
            if (btnAuto && this.state.matchTime < 90) btnAuto.disabled = false;
        }
    },

    // =====================================================================================================================
    // POST-MATCH
    // =====================================================================================================================
    postMatchAnalysis() {
        const myClub = this.state.myClub;
        const cm = this.state.currentMatch;
        const isCup = cm.competition === 'cup';
        const isMyHome = cm.home.name === myClub.name;
        const myGoals = isMyHome ? this.state.matchScore.home : this.state.matchScore.away;
        const oppGoals = isMyHome ? this.state.matchScore.away : this.state.matchScore.home;

        let result = '', budgetChange = 0, moraleChange = 0, boardChange = 0;

if (isCup) {
            // Cup match: no league stats update
            cm.played = true;
            if (myGoals > oppGoals) {
                result = 'Victoire en Coupe !';
                budgetChange = 5000;
                moraleChange = 10; boardChange = 3;
                cm.winner = myClub;
                cm.score = `${myGoals}-${oppGoals}`;
            } else if (myGoals === oppGoals) {
                // Penalty shootout
                const penWin = Math.random() < 0.5;
                cm.score = `${myGoals}-${oppGoals} (tab)`;
                if (penWin) {
                    result = 'Qualification aux tirs au but !';
                    moraleChange = 5; boardChange = 1;
                    cm.winner = myClub;
                } else {
                    result = 'Élimination aux tirs au but...';
                    moraleChange = -3; boardChange = -2;
                    cm.winner = cm.home.name === myClub.name ? cm.away : cm.home;
                }
                budgetChange = 3000;
            } else {
                result = 'Élimination en Coupe';
                budgetChange = 1000;
                moraleChange = -5; boardChange = -3;
                cm.winner = cm.home.name === myClub.name ? cm.away : cm.home;
                cm.score = `${myGoals}-${oppGoals}`;
            }
            this.progressCupRound(true);

            this.state.budget += budgetChange;
            this.state.morale = Math.min(100, Math.max(0, this.state.morale + moraleChange));
            this.state.boardConfidence = Math.min(100, Math.max(0, this.state.boardConfidence + boardChange));

            this.showScreen('postmatch');
            this.renderPostMatchScreen(result, myGoals, oppGoals, budgetChange, moraleChange, boardChange, true);
            this.saveGameState();
            return;
        }

        // --- LEAGUE MATCH (existing logic) ---
        const homeT = this.state.league.find(t => t.name === cm.home.name);
        const awayT = this.state.league.find(t => t.name === cm.away.name);

        const upd = (team, gf, ga) => {
            if (!team) return;
            team.goalsFor += gf; team.goalsAgainst += ga; team.goalDiff = team.goalsFor - team.goalsAgainst;
            if (gf > ga) { team.wins++; team.points += 3; }
            else if (gf === ga) { team.draws++; team.points += 1; }
            else { team.losses++; }
        };
        upd(homeT, this.state.matchScore.home, this.state.matchScore.away);
        upd(awayT, this.state.matchScore.away, this.state.matchScore.home);

        if (myGoals > oppGoals) {
            result = 'Victoire !';
            budgetChange = 8000 + this.state.stadiumLevel * 2000;
            moraleChange = 8; boardChange = 8;
            myClub.form.push('W');
        } else if (myGoals === oppGoals) {
            result = 'Match Nul';
            budgetChange = 4000 + this.state.stadiumLevel * 1000;
            moraleChange = 1; boardChange = 1;
            myClub.form.push('D');
        } else {
            result = 'Défaite';
            budgetChange = 1500 + this.state.stadiumLevel * 500;
            moraleChange = -7; boardChange = -8;
            myClub.form.push('L');
        }
        if (this.state.coachStyle === 'financial') budgetChange = Math.round(budgetChange * 1.25);

        const gd = myGoals - oppGoals;
        if (Math.abs(gd) >= 3) moraleChange += gd > 0 ? 3 : -3;

        this.state.budget += budgetChange;
        this.state.morale = Math.min(100, Math.max(0, this.state.morale + moraleChange));
        this.state.boardConfidence = Math.min(100, Math.max(0, this.state.boardConfidence + boardChange));
        if (myClub.form.length > 5) myClub.form.shift();

        this.state.fixtures[cm.fixtureRoundIndex][cm.matchIndexInRound].played = true;
        this.state.fixtures[cm.fixtureRoundIndex][cm.matchIndexInRound].score = `${myGoals}-${oppGoals}`;

        const round = this.state.fixtures[cm.fixtureRoundIndex];
        round.forEach(m => {
            if (!m.played) {
                const hT = this.state.league.find(t => t.name === m.home.name);
                const aT = this.state.league.find(t => t.name === m.away.name);
                if (!hT || !aT) return;
                const sim = this.simulateAIMatch(hT, aT);
                m.played = true;
                m.score = `${sim.homeGoals}-${sim.awayGoals}`;
                upd(hT, sim.homeGoals, sim.awayGoals);
                upd(aT, sim.awayGoals, sim.homeGoals);
            }
        });

        this.showScreen('postmatch');
        this.renderPostMatchScreen(result, myGoals, oppGoals, budgetChange, moraleChange, boardChange, false);
        this.saveGameState();
    },

    // Full simulation for AI vs AI matches — utilise le même modèle réaliste
    // (buts attendus + tirage façon Poisson) que les matchs du joueur, calibré
    // pour ~2.7-2.9 buts/match et des scores qui reflètent le vrai écart de niveau.
    simulateAIMatch(home, away) {
        const { lambdaHome, lambdaAway } = this.computeGoalExpectancy(home, away);
        const randomFactor = 0.85 + Math.random() * 0.3; // 0.85 - 1.15, variance légère match à match
        const hg = this.poissonSample(lambdaHome * randomFactor);
        const ag = this.poissonSample(lambdaAway * randomFactor);
        for (let i = 0; i < hg; i++) this.registerGoalScorer(home, this.pickScorer(home));
        for (let i = 0; i < ag; i++) this.registerGoalScorer(away, this.pickScorer(away));
        return { homeGoals: hg, awayGoals: ag };
    },

    // =====================================================================================================================
    // BACKGROUND DIVISIONS — simulate the other 7 divisions' full season so promotions
    // and relegations happen everywhere on the pyramid, not just in the player's league.
    // =====================================================================================================================
    // Builds a double round-robin schedule (home & away) for an arbitrary list of teams.
    generateRoundRobinSchedule(teams) {
        const n = teams.length;
        if (n < 2) return [];
        const teamsRR = [...teams];
        const rounds = [];
        for (let round = 0; round < n - 1; round++) {
            const rf = [];
            for (let i = 0; i < n / 2; i++) {
                rf.push({ home: teamsRR[i], away: teamsRR[n - 1 - i] });
            }
            const last = teamsRR.pop();
            teamsRR.splice(1, 0, last);
            rounds.push(rf);
        }
        const half = rounds.length;
        for (let r = 0; r < half; r++) {
            rounds.push(rounds[r].map(m => ({ home: m.away, away: m.home })));
        }
        return rounds;
    },

    // Lightweight score-only simulation (same xG/Poisson model, no scorer tracking).
    // Used for divisions the player isn't currently in, so we don't pollute topScorers
    // or spend time on per-player goal attribution for teams the player never sees play.
    simulateScoreOnly(home, away) {
        const { lambdaHome, lambdaAway } = this.computeGoalExpectancy(home, away);
        const randomFactor = 0.85 + Math.random() * 0.3;
        const hg = this.poissonSample(lambdaHome * randomFactor);
        const ag = this.poissonSample(lambdaAway * randomFactor);
        return { homeGoals: hg, awayGoals: ag };
    },

    // Plays out an entire season (full double round-robin) for a division's teams,
    // updating points/wins/draws/losses/goals in place, then sorts the array by
    // final standings (Pts, then goal diff, then goals scored).
    simulateDivisionSeason(teams) {
        teams.forEach(t => {
            t.points = 0; t.wins = 0; t.draws = 0; t.losses = 0;
            t.goalsFor = 0; t.goalsAgainst = 0; t.goalDiff = 0;
        });
        const schedule = this.generateRoundRobinSchedule(teams);
        const upd = (t, gf, ga) => {
            t.goalsFor += gf; t.goalsAgainst += ga; t.goalDiff = t.goalsFor - t.goalsAgainst;
            if (gf > ga) { t.wins++; t.points += 3; }
            else if (gf === ga) { t.draws++; t.points += 1; }
            else { t.losses++; }
        };
        schedule.forEach(round => {
            round.forEach(m => {
                const sim = this.simulateScoreOnly(m.home, m.away);
                upd(m.home, sim.homeGoals, sim.awayGoals);
                upd(m.away, sim.awayGoals, sim.homeGoals);
            });
        });
        teams.sort((a, b) => b.points - a.points || b.goalDiff - a.goalDiff || b.goalsFor - a.goalsFor);
    },

    // =====================================================================================================================
    // END OF SEASON
    // =====================================================================================================================
endSeason() {
        this.state.league.sort((a,b) => b.points-a.points || b.goalDiff-a.goalDiff || b.goalsFor-a.goalsFor);
        const myPos = this.state.league.findIndex(t => t.name === this.state.myClub.name) + 1;
        const currentDiv = this.state.division;
        let seasonResult = '';

        // Championship victory is decided before we start shuffling teams between divisions.
        if (currentDiv === 1 && myPos === 1) {
            this.showScreen('victory'); this.renderVictoryScreen(); return;
        }

        // ---- Simulate every OTHER division's full season in the background ----
        // The player's own division was already played match by match during the season
        // (this.state.league / allDivisions[currentDiv] already holds real accumulated
        // stats). All 7 remaining divisions now play out their entire double round-robin
        // season at once, so their tables reflect real results too.
        for (let d = 1; d <= 8; d++) {
            if (d === currentDiv) continue;
            this.simulateDivisionSeason(this.state.allDivisions[d]);
        }

        // ---- Compute promotion/relegation movements for EVERY division at once ----
        // All 8 divisions have 16 teams. Promotion: top 3, Relegation: bottom 3.
        const promoCount = 3;
        const relCount = 3;
        const movers = []; // { team, from, to, type }
        for (let d = 1; d <= 8; d++) {
            const teams = this.state.allDivisions[d];
            if (!teams || teams.length === 0) continue;
            if (d > 1) {
                teams.slice(0, promoCount).forEach(t => movers.push({ team: t, from: d, to: d - 1, type: 'promotion' }));
            }
            if (d < 8) {
                teams.slice(-relCount).forEach(t => movers.push({ team: t, from: d, to: d + 1, type: 'relegation' }));
            }
        }

        // Apply all movements (computed from the final standings above, before any team changed division).
        movers.forEach(mv => {
            this.state.allDivisions[mv.from] = this.state.allDivisions[mv.from].filter(x => x.name !== mv.team.name);
            this.state.allDivisions[mv.to].push(mv.team);
            if (mv.team.name === this.state.myClub.name) {
                this.state.division = mv.to;
                seasonResult = mv.type === 'promotion' ? 'Promotion ! 🎉' : 'Relégation... 📉';
            }
        });

        // Build a short "around the pyramid" news summary (excludes the player's own division,
        // already shown via seasonResult / the end-of-season table).
        this.state.otherDivisionsNews = {};
        movers.forEach(mv => {
            if (mv.from === currentDiv || mv.team.name === this.state.myClub.name) return;
            if (!this.state.otherDivisionsNews[mv.from]) this.state.otherDivisionsNews[mv.from] = { promoted: [], relegated: [] };
            if (mv.type === 'promotion') this.state.otherDivisionsNews[mv.from].promoted.push(mv.team.name);
            else this.state.otherDivisionsNews[mv.from].relegated.push(mv.team.name);
        });

        // Safety net: ensure every division still has exactly 16 teams (should already hold,
        // since every division promotes/relegates the same counts, but this guards edge cases).
        for (let d = 1; d <= 8; d++) {
            if (!this.state.allDivisions[d]) this.state.allDivisions[d] = [];
            
            while (this.state.allDivisions[d].length > 16) {
                this.state.allDivisions[d].sort((a, b) => a.overall - b.overall);
                const surplus = this.state.allDivisions[d].shift();
                if (d < 8 && this.state.allDivisions[d + 1]) {
                    this.state.allDivisions[d + 1].push(surplus);
                }
            }
            while (this.state.allDivisions[d].length < 16) {
                if (d < 8 && this.state.allDivisions[d + 1] && this.state.allDivisions[d + 1].length > 16) {
                    this.state.allDivisions[d + 1].sort((a, b) => b.overall - a.overall);
                    const filler = this.state.allDivisions[d + 1].shift();
                    this.state.allDivisions[d].push(filler);
                } else {
                    const baseRating = this.randomBaseRatingForDivision(d);
                    const newTeam = this.buildTeam(this.generateRandomClubName(), baseRating);
                    this.state.allDivisions[d].push(newTeam);
                }
            }
        }

        if (!seasonResult) {
            if (myPos <= 3) seasonResult = 'Excellente saison ! 🌟';
            else if (myPos <= 8) seasonResult = 'Bonne saison (Maintien) ✅';
            else if (myPos <= 13) seasonResult = 'Saison mitigée...';
            else seasonResult = 'Saison difficile (Maintien) ⚠️';
        }

        // Board confidence evaluation
        const target = this.state.seasonObjective.target;
        let achieved = false;
        if (target === 'top3' && myPos <= 3) achieved = true;
        if (target === 'top5' && myPos <= 5) achieved = true;
        if (target === 'top2' && myPos <= 2) achieved = true;
        if (achieved) { this.state.boardConfidence = Math.min(100, this.state.boardConfidence + 20); this.state.budget += 30000; }
        else { this.state.boardConfidence = Math.max(0, this.state.boardConfidence - 15); }

        // Cup result summary
        const cupWinner = this.state.cup ? this.state.cup.winner : null;
        let cupLine = cupWinner ? `<p>🏆 Vainqueur de la Coupe Nationale: <strong>${cupWinner}</strong></p>` : '<p>🏆 Coupe Nationale: éliminé(e) avant la finale.</p>';
        if (cupWinner === this.state.myClub.name) {
            this.state.budget += 50000;
            this.state.boardConfidence = Math.min(100, this.state.boardConfidence + 15);
            cupLine = `<p style="color:var(--gold);font-size:1.1rem;">🏆 <strong>VOUS AVEZ GAGNÉ LA COUPE NATIONALE !</strong> (+50 000€, +15 confiance)</p>`;
        }

        // Player development
        if (this.state.myClub.squad) {
            this.state.myClub.squad.forEach(p => {
                p.age++;
                if (p.age < 26 && p.rating < p.potential) {
                    p.rating = Math.min(p.potential, p.rating + Math.floor(Math.random() * 3) + 1);
                } else if (p.age > 32) {
                    p.rating = Math.max(35, p.rating - Math.floor(Math.random() * 3));
                }
                p.value = this.calcPlayerValue(p.rating, p.age, p.position);
                p.injured = 0;
                p.condition = 100;
            });
        }

        // Re-establish references
        this.state.league = this.state.allDivisions[this.state.division];
        this.state.myClub = this.state.league.find(t => t.name === this.state.myClub.name) || this.state.myClub;
        this.recalcTeamStats();

        this.state.season++;
        this.state.morale = Math.min(100, this.state.morale + 5);
        this.setSeasonObjective();
        this.generateTransferMarket();

        this.state.cupSummary = cupLine;
        this.showScreen('endseason');
        this.renderEndSeasonScreen(seasonResult, myPos);
        this.saveGameState();
    },

    // =====================================================================================================================
    // RENDERING — WELCOME
    // =====================================================================================================================
    renderWelcomeScreen() {
        const clubInput = document.getElementById('club-name-input');
        const clubSugg = document.getElementById('club-suggestions');
        const clubDisp = document.getElementById('club-name-display');
        const coachBtns = document.querySelectorAll('.coach-style-btn');
        const btnStart = document.getElementById('btn-start-game');
        const cP = document.getElementById('color-primary');
        const cS = document.getElementById('color-secondary');

        let selName = '', selStyle = '';
        const updBtn = () => btnStart.disabled = !(selName && selStyle);

        clubInput.oninput = () => {
            selName = clubInput.value.trim();
            clubDisp.textContent = selName || 'Nom du club...';
            clubSugg.querySelectorAll('.club-suggestion').forEach(b => b.classList.remove('selected'));
            updBtn();
        };
        clubSugg.onclick = (e) => {
            if (e.target.classList.contains('club-suggestion')) {
                selName = e.target.dataset.name;
                clubInput.value = selName;
                clubDisp.textContent = selName;
                clubSugg.querySelectorAll('.club-suggestion').forEach(b => b.classList.remove('selected'));
                e.target.classList.add('selected');
                updBtn();
            }
        };
        coachBtns.forEach(b => b.onclick = () => {
            coachBtns.forEach(x => x.classList.remove('selected'));
            b.classList.add('selected');
            selStyle = b.dataset.style;
            updBtn();
        });
        cP.oninput = () => {
            document.documentElement.style.setProperty('--primary', cP.value);
            const h=cP.value,r=parseInt(h.substring(1,3),16),g=parseInt(h.substring(3,5),16),bl=parseInt(h.substring(5,7),16);
            document.documentElement.style.setProperty('--primary-rgb', `${r},${g},${bl}`);
        };
        cS.oninput = () => document.documentElement.style.setProperty('--secondary', cS.value);

        btnStart.onclick = () => {
            if (selName && selStyle) {
                const startDiv = document.getElementById('starting-division').value;
                this.setupPlayerClub(selName, selStyle, startDiv);
                this.generateFixtures();
                this.showScreen('dashboard');
                this.renderDashboard();
            }
        };
        updBtn();
    },

    // =====================================================================================================================
    // RENDERING — DASHBOARD
    // =====================================================================================================================
    renderDashboard() {
        const c = this.state.myClub;
        if (!c) return;
        document.getElementById('club-name-display-dash').textContent = c.name;
        document.getElementById('division-badge').textContent = `Division ${this.state.division}`;
        document.getElementById('season-badge').textContent = `Saison ${this.state.season}`;
        document.getElementById('budget-display').textContent = `${this.state.budget.toLocaleString('fr-FR')}€`;
        document.getElementById('morale-display').textContent = this.state.morale;
        document.getElementById('moral-bar-fill').style.width = `${this.state.morale}%`;
        document.getElementById('moral-bar-fill').style.backgroundColor = this.getMoraleColor(this.state.morale);
        document.getElementById('club-badge').textContent = c.badge;

        // Team levels
        document.getElementById('val-atk').textContent = c.attack;
        document.getElementById('level-atk').style.width = `${c.attack}%`;
        document.getElementById('val-mid').textContent = c.midfield;
        document.getElementById('level-mid').style.width = `${c.midfield}%`;
        document.getElementById('val-def').textContent = c.defense;
        document.getElementById('level-def').style.width = `${c.defense}%`;
        document.getElementById('val-ovr').textContent = c.overall;
        document.getElementById('level-ovr').style.width = `${c.overall}%`;

        // Board confidence
        const bcEl = document.getElementById('board-confidence-display');
        if (bcEl) {
            bcEl.textContent = `${this.state.boardConfidence}/100`;
            bcEl.style.color = this.getMoraleColor(this.state.boardConfidence);
        }
        const soEl = document.getElementById('season-objective-display');
        if (soEl) soEl.textContent = this.state.seasonObjective ? this.state.seasonObjective.desc : '-';

        // Fixtures
        const fl = document.getElementById('fixture-list');
        fl.innerHTML = '';
        let nextHtml = '<p>Aucun match à venir.</p>';
        let found = false;
        this.state.fixtures.forEach((round, ri) => {
            round.forEach(m => {
                if (!m.played && (m.home.name===c.name||m.away.name===c.name) && !found) {
                    const opp = m.home.name===c.name ? m.away : m.home;
                    nextHtml = `
                        <div class="match-team-logo">${c.badge}</div>
                        <span class="match-team-name">${c.name}</span>
                        <span class="match-vs">VS</span>
                        <span class="match-team-name">${opp.name}</span>
                        <div class="match-team-logo" style='background:var(--bg-hover);'>${opp.badge}</div>
                        <small>${m.home.name===c.name ? 'À Domicile' : 'À l'+'\''+'Extérieur'}</small>`;
                    found = true;
                }
                const it = document.createElement('div');
                it.className = 'fixture-item';
                let st = '';
                if (m.played) st = `<span style='font-weight:bold;color:var(--accent);'>${m.score}</span>`;
                else st = `<span style='color:var(--text-faint);'>À venir</span>`;
                it.innerHTML = `<span class="fixture-date">J${ri+1}</span><span class="fixture-match">${m.home.name} v ${m.away.name}</span><span class="fixture-score">${st}</span>`;
                fl.appendChild(it);
            });
        });
        document.getElementById('next-match-info').innerHTML = nextHtml;

        // Form
        document.getElementById('recent-form').innerHTML = c.form.map(r => `<span class="form-result ${r==='W'?'win':r==='D'?'draw':'loss'}">${r}</span>`).join('') || '<small style="color:var(--text-faint)">Aucun match joué</small>';

        // League table
        this.renderLeagueTable(this.state.league, 'league-table');

        // Top scorers
        this.renderTopScorers();

        // Shop
        const si = document.getElementById('shop-items');
        si.innerHTML = '';
        this.state.shop.forEach(item => {
            const d = document.createElement('div');
            d.className = 'shop-item';
            d.innerHTML = `<div class="shop-item-info"><h4>${item.name}</h4><p>${item.description}</p></div><span class="shop-item-cost">${item.cost.toLocaleString('fr-FR')}€</span><button class="btn btn-secondary" data-id="${item.id}" ${this.state.budget<item.cost?'disabled':''}>Acheter</button>`;
            si.appendChild(d);
        });
        document.querySelectorAll('#shop-items .btn').forEach(b => b.onclick = (e) => this.purchaseShopItem(e.target.dataset.id));

        // Squad summary
        this.renderSquadSummary();

        // Random event
        this.renderRandomEvent();

        document.getElementById('btn-play-match').onclick = () => this.advanceToNextMatch();
    },

    renderSquadSummary() {
        const el = document.getElementById('squad-summary');
        if (!el || !this.state.myClub.squad) return;
        const injured = this.state.myClub.squad.filter(p => p.injured > 0);
        let html = `<p><strong>${this.state.myClub.squad.length} joueurs</strong> dans l'effectif</p>`;
        if (injured.length > 0) {
            html += `<p style="color:var(--red);">🚑 ${injured.length} blessé(s): ${injured.map(p=>`${p.name} (${p.injured}m)`).join(', ')}</p>`;
        } else {
            html += `<p style="color:var(--green);">✅ Aucun blessé</p>`;
        }
        el.innerHTML = html;
    },

    renderTopScorers() {
        const el = document.getElementById('top-scorers-list');
        if (!el) return;
        const top = [...this.state.topScorers].sort((a,b) => b.goals - a.goals).slice(0, 8);
        if (top.length === 0) { el.innerHTML = '<small style="color:var(--text-faint)">Pas encore de buts marqués</small>'; return; }
        el.innerHTML = top.map((s,i) => `<div class="scorer-row ${s.team===this.state.myClub.name?'my-scorer':''}"><span>${i+1}. ${s.name}</span><small>${s.team}</small><strong>${s.goals}⚽</strong></div>`).join('');
    },

    renderLeagueTable(teams, elementId) {
        teams.sort((a,b) => b.points-a.points || b.goalDiff-a.goalDiff || b.goalsFor-a.goalsFor);
        const el = document.getElementById(elementId);
        if (!el) return;
        let html = `<table class="league-table"><thead><tr><th>#</th><th>Équipe</th><th>Pts</th><th>J</th><th>G</th><th>N</th><th>P</th><th>BP</th><th>BC</th><th>Diff</th></tr></thead><tbody>`;
teams.forEach((t,i) => {
            let cls = '';
            const div = this.state.division;
            // Top 3 = promotion (except D1 where it's just top positions)
            if (i < 3 && div > 1) cls += 'promo ';
            if (i === 0 && div === 1) cls += 'promo '; // Champion
            // Bottom 3 = relegation (except D8)
            if (i >= teams.length - 3 && div < 8) cls += 'relegation ';
            if (t.name===this.state.myClub.name) cls += 'current-team';
            html += `<tr class="${cls.trim()}"><td>${i+1}</td><td class="team-name">${t.name}</td><td>${t.points}</td><td>${t.wins+t.draws+t.losses}</td><td>${t.wins}</td><td>${t.draws}</td><td>${t.losses}</td><td>${t.goalsFor}</td><td>${t.goalsAgainst}</td><td>${t.goalDiff>=0?'+':''}${t.goalDiff}</td></tr>`;
        });
        html += '</tbody></table>';
        el.innerHTML = html;
    },

    // =====================================================================================================================
    // RENDERING — MATCH
    // =====================================================================================================================
    renderMatchScreen() {
        const cm = this.state.currentMatch;
        if (!cm) return;
        const myClub = this.state.myClub;
        const isMyHome = cm.home.name === myClub.name;

        document.getElementById('match-badge-home').textContent = cm.home.badge;
        document.getElementById('match-team-home-name').textContent = cm.home.name;
        document.getElementById('match-badge-away').textContent = cm.away.badge;
        document.getElementById('match-team-away-name').textContent = cm.away.name;

        const bH = document.getElementById('match-badge-home'), bA = document.getElementById('match-badge-away');
        if (isMyHome) { bH.style.background='var(--primary)'; bH.style.borderColor='var(--secondary)'; bA.style.background='var(--bg-hover)'; bA.style.borderColor='var(--border)'; }
        else { bA.style.background='var(--primary)'; bA.style.borderColor='var(--secondary)'; bH.style.background='var(--bg-hover)'; bH.style.borderColor='var(--border)'; }

        document.getElementById('match-score-home').textContent = this.state.matchScore.home;
        document.getElementById('match-score-away').textContent = this.state.matchScore.away;
        document.getElementById('match-timer-text').textContent = `${this.state.matchTime}'`;
        document.getElementById('timer-fill').style.width = `${(this.state.matchTime/90)*100}%`;
        document.getElementById('match-half-text').textContent = this.state.matchTime<=45 ? '1ère Mi-temps' : '2ème Mi-temps';

        const com = document.getElementById('match-commentary');
        com.innerHTML = this.state.matchEvents.map(e => `<p>${e}</p>`).join('');
        com.scrollTop = com.scrollHeight;

        document.getElementById('btn-match-next').disabled = (this.state.matchTime >= 90);
        document.getElementById('btn-match-auto').disabled = (this.state.matchTime >= 90);
    },

    renderPostMatchScreen(result, myGoals, oppGoals, budgetChange, moraleChange, boardChange, isCup = false) {
        const c = this.state.myClub;
        const cm = this.state.currentMatch;
        const isMyHome = cm.home.name === c.name;
        const opp = isMyHome ? cm.away : cm.home;

        const titleEl = document.getElementById('postmatch-title');
        titleEl.textContent = result;
        titleEl.style.color = result.includes('Victoire') || result.includes('Qualification') ? 'var(--green)' : result.includes('Nul') ? 'var(--blue)' : 'var(--red)';
        document.getElementById('pm-team-home').textContent = cm.home.name;
        document.getElementById('pm-team-away').textContent = cm.away.name;
        document.getElementById('pm-score').textContent = `${this.state.matchScore.home} - ${this.state.matchScore.away}`;

        let injHtml = '';
        if (this.state.matchInjuries.length > 0) {
            injHtml = this.state.matchInjuries.map(i => `<p style="color:var(--red);">🚑 ${i.name} blessé pour ${i.weeks} match(s)</p>`).join('');
        }

document.getElementById('postmatch-stats').innerHTML = `
            <p><strong>${c.name}:</strong> ${myGoals} but(s) | <strong>${opp.name}:</strong> ${oppGoals} but(s)</p>
            ${injHtml}
            <p style="margin-top:8px;font-size:0.85rem;color:var(--text-faint);">Possession estimée: ${isMyHome ? 52 : 48}% - ${isMyHome ? 48 : 52}%</p>
        `;
        const moneyCol = budgetChange>=0 ? 'var(--green)' : 'var(--red)';
        document.getElementById('pm-money').innerHTML = `Revenus: <span style='color:${moneyCol};font-weight:bold;'>+${budgetChange.toLocaleString('fr-FR')}€</span> — Budget total: ${this.state.budget.toLocaleString('fr-FR')}€`;
        const morCol = moraleChange>=0 ? 'var(--green)' : 'var(--red)';
        document.getElementById('pm-morale').innerHTML = `Moral: <span style='color:${morCol};'>${moraleChange>=0?'+':''}${moraleChange}</span> → ${this.state.morale} | Conseil: <span style='color:${boardChange>=0?'var(--green)':'var(--red)'};'>${boardChange>=0?'+':''}${boardChange}</span> → ${this.state.boardConfidence}`;

        if (!isCup) {
            this.renderLeagueTable(this.state.league, 'pm-table');
        } else {
            document.getElementById('pm-table').innerHTML = '<p style="color:var(--text-faint);text-align:center;">🏆 Match de Coupe — pas de mise à jour du classement</p>';
        }

        document.getElementById('btn-continue-dashboard').onclick = () => { this.showScreen('dashboard'); this.renderDashboard(); };
    },

    renderEndSeasonScreen(seasonResult, myPos) {
        const c = this.state.myClub;
        document.getElementById('endseason-title').textContent = `🏁 Fin de Saison ${this.state.season - 1}`;
        const resEl = document.getElementById('endseason-result');
        resEl.textContent = `${seasonResult} — ${myPos}e place en Division ${this.state.division + (seasonResult.includes('Promotion')?1:seasonResult.includes('Relégation')?-1:0)}`;
        resEl.className = `endseason-result ${seasonResult.includes('Promotion')?'promotion':seasonResult.includes('Relégation')?'relegation':''}`;

        document.getElementById('endseason-stats').innerHTML = `
            <p>📊 Budget: ${this.state.budget.toLocaleString('fr-FR')}€</p>
            <p>😄 Moral: ${this.state.morale}/100</p>
            <p>👔 Confiance du conseil: ${this.state.boardConfidence}/100</p>
            <p>⭐ Niveau: ATK ${c.attack} | MID ${c.midfield} | DEF ${c.defense} (OVR ${c.overall})</p>
            <p>🎯 Objectif prochain: ${this.state.seasonObjective.desc}</p>
        `;
        this.renderLeagueTable(this.state.allDivisions[this.state.division], 'endseason-table');

        // Cup result
        const cupLine = this.state.cupSummary || '';

        // Around the pyramid: promotions/relegations in the other 7 divisions
        let divNewsHtml = '';
        const news = this.state.otherDivisionsNews || {};
        const divsWithNews = Object.keys(news).map(Number).sort((a,b)=>a-b);
        if (divsWithNews.length > 0) {
            divNewsHtml = `<h3>📰 Ailleurs dans la pyramide</h3><div class="other-divisions-news">`;
            divsWithNews.forEach(d => {
                const n = news[d];
                divNewsHtml += `<p style="font-size:0.85rem;margin-bottom:6px;"><strong>Division ${d}:</strong> `;
                if (n.promoted.length) divNewsHtml += `<span style="color:var(--green);">▲ Montée: ${n.promoted.join(', ')}</span> `;
                if (n.relegated.length) divNewsHtml += `<span style="color:var(--red);">▼ Descente: ${n.relegated.join(', ')}</span>`;
                divNewsHtml += `</p>`;
            });
            divNewsHtml += `</div>`;
        }

        document.getElementById('endseason-offers').innerHTML = `
            ${cupLine}
            ${divNewsHtml}
            <h3>🔁 Mercato Estival</h3>
            <p>De nouveaux joueurs sont disponibles sur le marché des transferts. Rendez-vous sur le tableau de bord pour renforcer votre effectif !</p>
        `;
        document.getElementById('btn-next-season').onclick = () => {
            this.generateFixtures();
            this.generateNationalCup();
            this.showScreen('dashboard');
            this.renderDashboard();
        };
    },

    renderVictoryScreen() {
        const c = this.state.myClub;
        document.getElementById('victory-stats').innerHTML = `
            <p>Après ${this.state.season - 1} saisons, ${c.name} est CHAMPION de Division 1 !</p>
            <p>Budget final: ${this.state.budget.toLocaleString('fr-FR')}€</p>
            <p>Niveau: ATK ${c.attack} | MID ${c.midfield} | DEF ${c.defense}</p>
        `;
    },

    getMoraleColor(v) {
        if (v > 75) return 'var(--green)';
        if (v > 45) return 'var(--yellow)';
        return 'var(--red)';
    },

    // =====================================================================================================================
    // SHOP & TRANSFERS
    // =====================================================================================================================
    purchaseShopItem(id) {
        const item = this.state.shop.find(s => s.id === id);
        if (!item || this.state.budget < item.cost) { if(item) alert('Budget insuffisant !'); return; }
        this.state.budget -= item.cost;
        if (item.effect.attack) this.boostSquadStat('FWD', item.effect.attack);
        if (item.effect.midfield) this.boostSquadStat('MID', item.effect.midfield);
        if (item.effect.defense) this.boostSquadStat('DEF', item.effect.defense);
        if (item.effect.morale) this.state.morale = Math.min(100, this.state.morale + item.effect.morale);
        if (item.effect.budget) this.state.budget += item.effect.budget;
        if (id === 'medical') this.state.medicalLevel++;
        if (id === 'stadium') this.state.stadiumLevel++;
        this.recalcTeamStats();
        this.renderDashboard();
        this.saveGameState();
        alert(`${item.name} acheté avec succès !`);
    },

    boostSquadStat(pos, amount) {
        if (!this.state.myClub.squad) return;
        this.state.myClub.squad.filter(p => p.position === pos).forEach(p => {
            p.rating = Math.min(p.potential + 3, p.rating + amount);
            p.value = this.calcPlayerValue(p.rating, p.age, p.position);
        });
    },

    buyPlayer(playerId) {
        const p = this.state.transferMarket.find(x => x.id === playerId);
        if (!p) return;
        if (this.state.budget < p.askingPrice) { alert('Budget insuffisant !'); return; }
        this.state.budget -= p.askingPrice;
        const newP = { ...p, id:'p_'+Math.random().toString(36).substring(2,11), goals:0, injured:0, starter:false };
        delete newP.askingPrice;
        this.state.myClub.squad.push(newP);
        // remove from market, add replacement
        this.state.transferMarket = this.state.transferMarket.filter(x => x.id !== playerId);
        const baseRating = this.state.division === 1 ? 70 : this.state.division === 2 ? 60 : this.state.division === 3 ? 50 : 45;
        const rating = baseRating + Math.floor(Math.random()*15) - 5;
        const age = Math.floor(Math.random()*18) + 17;
        const pos = ['GK','DEF','MID','FWD'][Math.floor(Math.random()*4)];
        this.state.transferMarket.push({
            id:'tm_'+Math.random().toString(36).substring(2,11),
            name:this.randomPlayerName(), position:pos, rating, potential: age<23?Math.min(95,rating+Math.floor(Math.random()*10)+3):rating, age,
            value:this.calcPlayerValue(rating,age,pos),
            askingPrice: Math.round(this.calcPlayerValue(rating,age,pos)*1.3/1000)*1000
        });
        this.recalcTeamStats();
        this.renderTransferMarket();
        this.renderDashboard();
        this.saveGameState();
        alert(`${p.name} rejoint ${this.state.myClub.name} !`);
    },

    sellPlayer(playerId) {
        if (!this.state.myClub.squad) return;
        const p = this.state.myClub.squad.find(x => x.id === playerId);
        if (!p) return;
        const starters = this.state.myClub.squad.filter(x => x.starter && x.position === p.position && x.id !== playerId && x.injured === 0);
        if (p.starter && starters.length === 0) { alert(`Impossible de vendre ${p.name}: plus aucun titulaire à ce poste !`); return; }
        const sellPrice = Math.round(p.value * 0.85 / 1000) * 1000;
        this.state.budget += sellPrice;
        this.state.myClub.squad = this.state.myClub.squad.filter(x => x.id !== playerId);
        // promote a sub to starter if needed
        const sub = this.state.myClub.squad.find(x => !x.starter && x.position === p.position);
        if (sub && p.starter) sub.starter = true;
        this.recalcTeamStats();
        this.renderSquadPanel();
        this.renderDashboard();
        this.saveGameState();
        alert(`${p.name} vendu pour ${sellPrice.toLocaleString('fr-FR')}€.`);
    },

    toggleStarter(playerId) {
        if (!this.state.myClub.squad) return;
        const p = this.state.myClub.squad.find(x => x.id === playerId);
        if (!p || p.injured > 0) return;
        if (p.starter) {
            const others = this.state.myClub.squad.filter(x => x.position === p.position && x.starter && x.id !== playerId && x.injured === 0);
            const sub = this.state.myClub.squad.find(x => !x.starter && x.position === p.position && x.injured === 0);
            if (others.length === 0 || !sub) { alert('Rotation impossible à ce poste.'); return; }
            p.starter = false; sub.starter = true;
        } else {
            const starters = this.state.myClub.squad.filter(x => x.position === p.position && x.starter);
            // limit starters per position
            const limits = { GK:1, DEF:4, MID:4, FWD:2 };
            if (starters.length >= (limits[p.position]||2)) {
                starters[0].starter = false;
            }
            p.starter = true;
        }
        this.recalcTeamStats();
        this.renderSquadPanel();
        this.renderDashboard();
        this.saveGameState();
    },

    renderSquadPanel() {
        const el = document.getElementById('squad-list');
        if (!el || !this.state.myClub.squad) return;
        const posColor = { GK:'var(--yellow)', DEF:'var(--blue)', MID:'var(--green)', FWD:'var(--red)' };
        let html = '<table class="squad-table"><thead><tr><th>Joueur</th><th>Poste</th><th>Âge</th><th>Note</th><th>Buts</th><th>Valeur</th><th>Statut</th><th>Actions</th></tr></thead><tbody>';
        this.state.myClub.squad.sort((a,b) => {
            const posOrder = {GK:0,DEF:1,MID:2,FWD:3};
            if (posOrder[a.position] !== posOrder[b.position]) return posOrder[a.position]-posOrder[b.position];
            return b.rating - a.rating;
        }).forEach(p => {
            html += `<tr>
                <td class="player-name">${p.name}</td>
                <td><span class="pos-badge" style='background:${posColor[p.position]};'>${p.position}</span></td>
                <td>${p.age}</td>
                <td><strong>${p.rating}</strong>${p.potential>p.rating?` <small style='color:var(--text-faint)'>(→${p.potential})</small>`:''}</td>
                <td>${p.goals}⚽</td>
                <td>${(p.value/1000).toFixed(0)}k€</td>
                <td>${p.injured>0?`<span style='color:var(--red);'>🚑 ${p.injured}m</span>`:`<span style='color:${p.starter?'var(--green)':'var(--text-faint)'}'>${p.starter?'Titulaire':'Remplaçant'}</span>`}</td>
                <td>
                    <button class="btn-mini" onclick="Game.toggleStarter('${p.id}')">↕</button>
                    <button class="btn-mini btn-danger-mini" onclick="Game.sellPlayer('${p.id}')">💵</button>
                </td>
            </tr>`;
        });
        html += '</tbody></table>';
        el.innerHTML = html;
    },

    renderTransferMarket() {
        const el = document.getElementById('transfer-list');
        if (!el) return;
        const posColor = { GK:'var(--yellow)', DEF:'var(--blue)', MID:'var(--green)', FWD:'var(--red)' };
        let html = '<table class="squad-table"><thead><tr><th>Joueur</th><th>Poste</th><th>Âge</th><th>Note</th><th>Potentiel</th><th>Prix</th><th>Action</th></tr></thead><tbody>';
        this.state.transferMarket.sort((a,b) => b.rating - a.rating).forEach(p => {
            const can = this.state.budget >= p.askingPrice;
            html += `<tr>
                <td class="player-name">${p.name}</td>
                <td><span class="pos-badge" style='background:${posColor[p.position]};'>${p.position}</span></td>
                <td>${p.age}</td>
                <td><strong>${p.rating}</strong></td>
                <td>${p.potential>p.rating?`<span style='color:var(--green);'>${p.potential}</span>`:p.potential}</td>
                <td style='color:var(--accent);font-weight:bold;'>${p.askingPrice.toLocaleString('fr-FR')}€</td>
                <td><button class="btn-mini" onclick="Game.buyPlayer('${p.id}')" ${can?'':'disabled'}>Acheter</button></td>
            </tr>`;
        });
        html += '</tbody></table>';
        el.innerHTML = html;
    },

    // =====================================================================================================================
    // EVENTS
    // =====================================================================================================================
    renderCupPanel() {
        const el = document.getElementById('cup-content');
        if (!el) return;
        if (!this.state.cup || !this.state.cup.rounds) {
            el.innerHTML = '<p style="color:var(--text-faint);text-align:center;">🏆 La Coupe Nationale n\'a pas encore été générée. Commencez une nouvelle saison.</p>';
            return;
        }

        const cup = this.state.cup;
        const roundNames = { 128:'128es de finale', 64:'64es de finale', 32:'32es de finale', 16:'Huitièmes', 8:'Quarts de finale', 4:'Demi-finales', 2:'Finale' };
        let html = '';

        // Show progress
        if (cup.winner) {
            html += `<div class="cup-header"><h4>🏆 COUPE NATIONALE — TERMINÉE</h4><p style="color:var(--gold);font-size:1.1rem;">🏆 Vainqueur : <strong>${cup.winner}</strong></p></div>`;
        } else if (cup.myEliminated) {
            html += `<div class="cup-header"><h4>🏆 COUPE NATIONALE — ÉLIMINÉ</h4><p style="color:var(--red);">${cup.history[cup.history.length-1] || 'Éliminé'}</p></div>`;
        } else {
            html += `<div class="cup-header"><h4>🏆 COUPE NATIONALE — EN COURS</h4><p style="color:var(--green);">${cup.history[cup.history.length-1] || 'En lice'} | Prochain tour: ${roundNames[cup.currentRound] || '...'}</p></div>`;
        }

        // Show current round matches
        const currentRound = cup.winner ? null : cup.currentRound;
        if (currentRound && cup.rounds[currentRound]) {
            html += `<h5 style="color:var(--accent);margin-top:12px;">📋 ${roundNames[currentRound]} (tour en cours)</h5>`;
            html += '<div class="cup-bracket">';
            cup.rounds[currentRound].forEach(m => {
                const my = m.home.name === this.state.myClub.name || m.away.name === this.state.myClub.name;
                html += `<div class="cup-match ${my?'my-cup-match':''}">
                    <span>${m.home.name} vs ${m.away.name}</span>
                    ${m.played ? `<span class="cup-score">${m.score} → ${m.winner.name}</span>` : '<span style="color:var(--text-faint);">À jouer</span>'}
                </div>`;
            });
            html += '</div>';
        }

        // Show finished rounds summary
        [128,64,32,16,8,4,2].forEach(r => {
            if (r >= (cup.currentRound || 64) || !cup.rounds[r] || cup.rounds[r].length === 0) return;
            if (r === 64 && cup.winner) {
                html += `<h5 style="color:var(--text-faint);margin-top:10px;">📜 ${roundNames[r]}</h5>`;
                html += '<div class="cup-bracket cup-done">';
                cup.rounds[r].forEach(m => {
                    html += `<div class="cup-match">${m.home.name} vs ${m.away.name} <span class="cup-score">${m.score||'?'} → ${m.winner?m.winner.name:'?'}</span></div>`;
                });
                html += '</div>';
            }
        });

        // History
        if (cup.history.length > 0) {
            html += `<h5 style="color:var(--text-faint);margin-top:12px;">📜 Parcours</h5>`;
            html += cup.history.map(h => `<p style="font-size:0.85rem;color:var(--text-dim);">${h}</p>`).join('');
        }

        el.innerHTML = html;
    },
    setupEventListeners() {
        // Match: Next → advance 3 minutes (manual step)
        const btnNext = document.getElementById('btn-match-next');
        const btnAuto = document.getElementById('btn-match-auto');
        if (btnNext) btnNext.onclick = () => {
            // Sécurité : ne rien faire si le match est terminé
            if (this.state.matchTime >= 90) return;
            const panel = document.getElementById('match-tactical');
            if (panel) { panel.classList.remove('active'); panel.style.display = 'none'; }
            this.state.autoMode = false;
            if (btnAuto) btnAuto.disabled = false;
            btnNext.disabled = false;
            this.simulateMatchBlock(3);
        };
        // Match: Auto → continuous flow (starts if not running)
        if (btnAuto) btnAuto.onclick = () => {
            // Sécurité : ne rien faire si le match est terminé
            if (this.state.matchTime >= 90) return;
            const panel = document.getElementById('match-tactical');
            if (panel) { panel.classList.remove('active'); panel.style.display = 'none'; }
            this.state.autoMode = true;
            btnAuto.disabled = true;
            btnNext.disabled = true;
            this.startMatchFlow();
        };

        // Nav tabs
        document.querySelectorAll('.nav-tab').forEach(tab => {
            tab.onclick = () => {
                const target = tab.dataset.target;
                document.querySelectorAll('.dash-panel').forEach(p => p.style.display = 'none');
                document.getElementById(target).style.display = '';
                document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                if (target === 'panel-squad') this.renderSquadPanel();
                if (target === 'panel-market') this.renderTransferMarket();
                if (target === 'panel-cup') this.renderCupPanel();
            };
        });
    },


    renderRandomEvent() {
        const el = document.getElementById('event-content');
        if (!el) return;
        const events = [
            {
                title: "🤕 Joueur fatigué",
                desc: "Un joueur clé est à bout de souffle. Le reposez-vous ?",
                choices: [
                    { txt: "Le reposer (+5 Moral)", eff: () => { this.state.morale = Math.min(100, this.state.morale+5); } },
                    { txt: "Le faire jouer (-5 Moral)", eff: () => { this.state.morale = Math.max(0, this.state.morale-5); } }
                ]
            },
            {
                title: "📣 Soutien des fans",
                desc: "Les supporters organisent une soirée de soutien. Bienfait psychologique ?",
                choices: [
                    { txt: "Accepter (+8 Moral)", eff: () => { this.state.morale = Math.min(100, this.state.morale+8); } },
                    { txt: "Refuser (focus football)", eff: () => {} }
                ]
            },
            {
                title: "💰 Offre sponsor",
                desc: "Un sponsor propose 8000€ pour afficher sa marque.",
                choices: [
                    { txt: "Accepter (+8000€)", eff: () => { this.state.budget += 8000; } },
                    { txt: "Refuser (+3 confiance conseil)", eff: () => { this.state.boardConfidence = Math.min(100, this.state.boardConfidence+3); } }
                ]
            },
            {
                title: "📰 Presse critique",
                desc: "Les journalistes critiquent votre style de jeu. Réagissez-vous ?",
                choices: [
                    { txt: "Répondre publiquement (risqué)", eff: () => { if(Math.random()<0.5){this.state.morale=Math.min(100,this.state.morale+5);alert('Réponse appréciée ! +5 Moral');}else{this.state.morale=Math.max(0,this.state.morale-5);alert('Réponse maladroite. -5 Moral');} } },
                    { txt: "Ignorer (+2 confiance)", eff: () => { this.state.boardConfidence = Math.min(100, this.state.boardConfidence+2); } }
                ]
            }
        ];
        // Only show event ~50% of the time
        if (Math.random() > 0.5) {
            el.innerHTML = '<p style="color:var(--text-faint);text-align:center;">Aucun événement particulier aujourd\'hui. Préparez votre prochain match.</p>';
            return;
        }
        const ev = events[Math.floor(Math.random()*events.length)];
        el.innerHTML = `
            <div class="event-title">${ev.title}</div>
            <p>${ev.desc}</p>
            <div class="event-choices">
                ${ev.choices.map((c,i)=>`<button class="event-choice-btn" data-i="${i}">${c.txt}</button>`).join('')}
            </div>
        `;
        el.querySelectorAll('.event-choice-btn').forEach(b => b.onclick = (e) => {
            ev.choices[parseInt(e.target.dataset.i)].eff();
            el.innerHTML = '<p style="color:var(--green);text-align:center;">✅ Événement résolu.</p>';
            this.renderDashboard();
            this.saveGameState();
        });
    }
};

// Initialize
document.addEventListener('DOMContentLoaded', () => Game.initGame());