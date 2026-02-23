// src/services/tournamentNotification.service.ts
// Smart Alias System - Handles alias resolution and tournament match notifications

import { getUserByTournamentAlias } from './user.service';
import { getIO } from '../socket';

export interface TournamentPlayer {
    alias: string;
    userId: number | null;
    username: string | null;
}

/**
 * Resolves an array of player aliases to user IDs where possible.
 * For each alias, checks if it matches a registered user's tournament alias.
 * 
 * @param aliases - Array of player aliases entered by tournament host
 * @returns Array of TournamentPlayer objects with userId populated if matched
 */
export const resolvePlayersToUsers = async (aliases: string[]): Promise<TournamentPlayer[]> => {
    const resolvedPlayers: TournamentPlayer[] = [];

    for (const alias of aliases) {
        const user = await getUserByTournamentAlias(alias);

        if (user) {
            resolvedPlayers.push({
                alias: alias,
                userId: user.id_user,
                username: user.username
            });
        } else {
            // Guest player - no linked account
            resolvedPlayers.push({
                alias: alias,
                userId: null,
                username: null
            });
        }
    }

    return resolvedPlayers;
};

/**
 * Sends a chat notification to a user that their tournament match is up next.
 * Uses the existing chat socket infrastructure to deliver a system message.
 * 
 * @param userId - The user ID to notify
 * @param hostName - The tournament host's name (for the message)
 * @param username - The target user's username (for socket room targeting)
 */
export const notifyPlayerForMatch = async (
    userId: number,
    hostName: string,
    username: string
): Promise<boolean> => {
    try {
        const io = getIO();
        const chatNamespace = io.of('/chat');

        // Target the user's personal room (user_<username>)
        const personalRoom = `user_${username}`;

        // 1. Chat History Message
    chatNamespace.to(personalRoom).emit('receive_message', {
        // CHANGE THIS LINE:
        text: `🎮 Your match is UP! Please head to ${hostName}'s computer immediately to play.`,
        sender: 'System',
        type: 'system',
        id: Date.now()
    });

    // 2. Toast Notification
    chatNamespace.to(personalRoom).emit('tournament_match_ready', {
        // CHANGE THIS LINE:
        message: `It's your turn! Go to ${hostName}'s computer now!`,
        hostName: hostName
    });

        console.log(`📢 Sent tournament match notification to user: ${username}`);
        return true;
    } catch (error) {
        console.error(`❌ Failed to send notification to user ${userId}:`, error);
        return false;
    }
};

/**
 * Notifies all linked players in an upcoming match.
 * 
 * @param players - Array of TournamentPlayer objects for the upcoming match
 * @param hostName - The tournament host's name
 */
export const notifyMatchPlayers = async (
    players: TournamentPlayer[],
    hostName: string
): Promise<void> => {
    for (const player of players) {
        if (player.userId && player.username) {
            await notifyPlayerForMatch(player.userId, hostName, player.username);
        }
    }
};
