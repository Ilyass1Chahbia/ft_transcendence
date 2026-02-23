// back_end/src/controllers/tournament.controller.ts

import { FastifyRequest, FastifyReply } from 'fastify';
import * as tournamentService from '../services/tournament.service';
import { NewTournamentPayload } from '../types/tournament-type';
import userService from '../services/user';
import { notifyMatchPlayers, resolvePlayersToUsers } from '../services/tournamentNotification.service';
import { ChatService } from '../chat/chatService';
// ✅ FIX 1: Static import instead of dynamic import
import { getIO } from '../socket';

export const createTournamentHandler = async (
  request: FastifyRequest<{ Body: NewTournamentPayload }>,
  reply: FastifyReply
) => {
  console.log('🏆🏆🏆 createTournamentHandler called with body:', JSON.stringify(request.body));
  try {
    // Get the creator's username to attach to the tournament
    // @ts-ignore - user is attached by middleware
    const userId = request.user?.id;
    let creatorName = "Host";

    if (userId) {
      const user = await userService.getUserById(userId);
      if (user) creatorName = user.username;
    }

    // Create tournament with host username for notifications
    const tournamentPayload = {
      ...request.body,
      hostUsername: creatorName
    };

    const tournament = await tournamentService.createTournament(tournamentPayload);

    // Smart Alias: Notify ALL linked players in the tournament
    try {
      const playerAliases = request.body.players;
      console.log('🏆 Tournament created. Checking aliases:', playerAliases);

      if (playerAliases.length > 0) {
        // Resolve all player aliases to check for linked users
        const resolvedPlayers = await resolvePlayersToUsers(playerAliases);
        console.log('🏆 Resolved players:', JSON.stringify(resolvedPlayers, null, 2));

        // Filter to only players that have a linked userId AND are not the creator
        const linkedPlayers = resolvedPlayers.filter(p =>
          p.userId !== null && p.username !== creatorName
        );
        console.log('🏆 Linked players to notify (excluding creator):', linkedPlayers);

        if (linkedPlayers.length > 0) {
          // Send notification to each linked player
          for (const player of linkedPlayers) {
            if (player.userId && player.username) {
              // ✅ FIX 1: Removed dynamic import. Using static getIO()
              const chatNamespace = getIO().of('/chat');

              // ✅ FIX 2: Force lowercase room name to match socket.ts connection logic
              const personalRoom = `user_${player.username.toLowerCase()}`;

              console.log(`📢 Sending notification to room: ${personalRoom}`);

              // 1. Chat History Message (Persistent)
              chatNamespace.to(personalRoom).emit('receive_message', {
                text: `🏆 You are in a local tournament hosted by ${creatorName}. Please head to their computer when it's your turn!`,
                sender: 'System',
                type: 'system',
                id: Date.now()
              });

              // 2. Toast Notification (Immediate Popup)
              chatNamespace.to(personalRoom).emit('tournament_invite', {
                message: `🏆 You are in ${creatorName}'s tournament! Go to their PC to play.`,
                hostName: creatorName,
                tournamentId: tournament.tournament_id
              });

              // Save notification to database for persistent chat history
              const notificationText = `🏆 You are in a local tournament hosted by ${creatorName}. Please head to their computer when it's your turn!`;
              try {
                const saveResult = await ChatService.saveMessage(creatorName, player.username, notificationText, 'system');
                console.log(`💾 Save result for ${player.username}:`, saveResult);
                if (saveResult && typeof saveResult === 'object' && 'in' in saveResult) {
                  // Save failed
                } else {
                  console.log(`💾 Saved tournament notification to chat for ${player.username}`);
                }
              } catch (saveErr) {
                // Failed to save notification
              }

              console.log(`📢 Notified ${player.username} about tournament from ${creatorName}`);
            }
          }
        } else {
          console.log('🏆 No linked players found to notify (all guests or creator only)');
        }
      }
    } catch (e) {
      // Failed to send Smart Alias notifications
    }

    reply.code(201).send(tournament);
  } catch (error) {
    reply.code(500).send({ message: 'Internal Server Error' });
  }
};

export const updateTournamentHandler = async (
  request: FastifyRequest<{ Params: { id: string }; Body: { winner: string } }>,
  reply: FastifyReply
) => {
  try {
    const id = Number(request.params.id);
    const { winner } = request.body;

    if (!winner) {
      return reply.code(400).send({ message: 'Winner name is required' });
    }

    const updated = await tournamentService.updateTournament(id, winner);
    reply.code(200).send(updated);
  } catch (error) {
    reply.code(500).send({ message: 'Internal Server Error' });
  }
};

export const getTournamentHandler = async (
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) => {
  try {
    const id = Number(request.params.id);
    const tournament = await tournamentService.getTournamentById(id);
    if (!tournament) {
      return reply.code(404).send({ message: 'Tournament not found' });
    }
    reply.code(200).send(tournament);
  } catch (error) {
    reply.code(500).send({ message: 'Internal Server Error' });
  }
};

/**
 * Smart Alias System: Notify players for an upcoming match.
 * Called when the tournament bracket advances and the next match is determined.
 */
export const notifyNextMatchHandler = async (
  request: FastifyRequest<{
    Params: { id: string };
    Body: { nextPlayerAliases: string[]; hostUsername?: string }
  }>,
  reply: FastifyReply
) => {
  try {
    const id = Number(request.params.id);
    const { nextPlayerAliases, hostUsername } = request.body;

    if (!nextPlayerAliases || nextPlayerAliases.length === 0) {
      return reply.code(400).send({ message: 'nextPlayerAliases is required' });
    }

    // Get tournament players data
    const players = await tournamentService.getTournamentPlayers(id);
    if (!players || players.length === 0) {
      return reply.code(404).send({ message: 'Tournament not found or no players' });
    }

    // Find the linked players for the given aliases
    const matchPlayers = players.filter((p: any) =>
      nextPlayerAliases.some((alias: string) =>
        alias.toLowerCase() === p.alias.toLowerCase()
      )
    );

    // Get host name - use provided or default
    const host = hostUsername || 'Host';

    // Notify linked players
    await notifyMatchPlayers(matchPlayers, host);

    reply.code(200).send({
      message: 'Notifications sent',
      notifiedPlayers: matchPlayers.filter((p: any) => p.userId).map((p: any) => p.alias)
    });
  } catch (error) {
    reply.code(500).send({ message: 'Internal Server Error' });
  }
};