"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import ConfirmationModal from "../../../../components/ConfirmationModal";
import { useChatStore } from "../chatStore";
import { getCurrentUser } from "../../../../lib/api";
import { ChatHeader } from "../header";
import { TheFooter } from "../theFooter";
import { MessagesList } from "../MessagesList";
import { InviteBanner } from "../inviteBanner";
import { useTranslation} from "@/lib/i18n";
import { WaitingInviteModal } from "../WaitingInviteModal"
import {RejectedInvite, TimeoutInvite} from "../RejecteTimeoutModal"

export default function ChatConversation() {
  const params = useParams();
  const router = useRouter();
  const chatPartnerName = typeof params.id === 'string' ? params.id : '';
  
  const [myUsername, setMyUsername] = useState<string>('');
  const [isLoadingUser, setIsLoadingUser] = useState(true);
  const { t } = useTranslation();
  const {
    connect, joinRoom,
    blockUser, setShowBlockModal,
    userExists, usersLoaded, clearUnreadCount,
    setCurrentChatPartner
  } = useChatStore();

  // --- Fetch current user on mount ---
  useEffect(() => {
    const fetchUser = async () => {
      try {
        const user = await getCurrentUser();
        setMyUsername(user?.username || 'guest');
      } catch (error) {
        setMyUsername('guest');
      } finally {
        setIsLoadingUser(false);
      }
    };
    fetchUser();
  }, []);

  // Redirect to home if user doesn't exist in the database
  useEffect(() => {
    if (usersLoaded && (!userExists(chatPartnerName) )) {
      router.replace('/chat');
    }
  }, [usersLoaded, chatPartnerName, userExists, router]);

  useEffect(() => {
    // Don't connect if invalid partner name or user doesn't exist
    if (!myUsername || isLoadingUser ) return;
    if (usersLoaded && (!userExists(chatPartnerName))) return;
    
    connect(myUsername); // 1. Connect (will skip if already connected from layout)
    joinRoom(myUsername, chatPartnerName); // 2. Join
    clearUnreadCount(chatPartnerName); // 3. Clear unread count
    setCurrentChatPartner(chatPartnerName); // 4. Set current chat partner to prevent unread increment
    
    // Clear current chat partner when leaving this conversation
    return () => {
      setCurrentChatPartner(null);
    };
  }, [myUsername, chatPartnerName, isLoadingUser, 
    usersLoaded, userExists, connect, joinRoom, clearUnreadCount, setCurrentChatPartner]);

  const confirmBlock = () => {
    blockUser(myUsername, chatPartnerName);
    setShowBlockModal(false);
  };
  // Show loading state while fetching user or waiting for users list
  if (isLoadingUser || !usersLoaded) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-400">{t("ChatConversation.loadingChat")}</div>
      </div>
    );
  }
  // If user doesn't exist, show loading (redirect will happen via useEffect)
  if (!userExists(chatPartnerName)) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-400">{t("ChatConversation.loadingChat")}</div>
      </div>
    );
  }
  return (
    <div className="max-w-7xl mx-auto min-w-[400px]  min-h-[500px] h-[calc(100vh-12rem)]">
      <div className="flex flex-col h-full justify-between">
        {/* --- HEADER --- */}
        <header className="border-b border-slate-700">
          <div className="h-20">
            <ChatHeader chatPartnerName={chatPartnerName} />
          </div>
          <InviteBanner chatPartnerName={chatPartnerName} />
        </header>
        {/* --- MESSAGES LIST --- */}
        <MessagesList />
        {/* --- FOOTER --- */}
        <TheFooter myUsername={myUsername} chatPartnerName={chatPartnerName} />
      </div>
      <ConfirmationModal
        message={t("ChatConversation.blockMessage")}
        onConfirm={confirmBlock}
      />
      <WaitingInviteModal />
      {/* Timeout Modal */}
      <TimeoutInvite  />
      {/* Rejected Modal */}
      <RejectedInvite />
    </div>
  );
}