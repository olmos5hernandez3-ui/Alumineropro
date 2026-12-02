import React from 'react';
import type { AppSkin, AppSkinVariant } from '../utils/storageHelpers';
import {
  ASSISTANT_CHARACTERS,
  AssistantAvatarId,
  AssistantCharacterSvg,
  RobotVariantChoice,
} from './AssistantCharacters';

interface AssistantCharacterGalleryProps {
  avatarId: AssistantAvatarId;
  robotVariant?: RobotVariantChoice;
  skin: AppSkin;
  skinVariant: AppSkinVariant;
  open: boolean;
  avatarPickerOpen: boolean;
  onUnlockAudio: () => void;
  onStopEventBubble: (e: React.SyntheticEvent) => void;
  onSelectRobotVariant?: (variant: RobotVariantChoice) => void;
  onSelectAvatar: (id: AssistantAvatarId) => void;
}

export const AssistantCharacterGallery: React.FC<AssistantCharacterGalleryProps> = ({
  avatarId,
  skin,
  skinVariant,
  open,
  avatarPickerOpen,
  onUnlockAudio,
  onStopEventBubble,
  onSelectAvatar,
}) => {
  return (
    <>
      {/* Galería completa de personajes: único Robot 3D oficial + todos los animales */}
      <div className="text-[10px] font-extrabold uppercase tracking-wide assistant-subtext mb-1.5">
        Personajes ({ASSISTANT_CHARACTERS.length})
      </div>
      <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[220px] overflow-y-auto pr-0.5">
        {ASSISTANT_CHARACTERS.map((char) => {
          const isSelected = char.id === avatarId;
          const shortName = char.id === 'robot' ? 'Alumi-Bot' : char.label.split(' ')[0];
          return (
            <button
              key={char.id}
              type="button"
              id={`btn-quick-avatar-${char.id}`}
              data-quick-avatar={char.id}
              aria-pressed={isSelected}
              title={`Cambiar a ${char.label}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onUnlockAudio();
              }}
              onPointerUp={onStopEventBubble}
              onTouchStart={(e) => {
                e.stopPropagation();
                onUnlockAudio();
              }}
              onTouchEnd={onStopEventBubble}
              onClick={(e) => {
                e.stopPropagation();
                onSelectAvatar(char.id);
              }}
              className={`flex flex-col items-center justify-center min-w-0 px-1 py-1.5 rounded-xl border transition-all cursor-pointer ${
                isSelected
                  ? 'border-sky-400 bg-sky-500/22 ring-1 ring-sky-400/70'
                  : 'border-[#4A6072]/40 bg-slate-900/50 hover:border-sky-400/60'
              }`}
            >
              <span className="w-8 h-8 flex items-center justify-center overflow-hidden">
                <AssistantCharacterSvg
                  avatarId={char.id}
                  size={30}
                  skin={skin}
                  skinVariant={skinVariant}
                  santaHat={skin === 'navidena'}
                  withHalo={false}
                  animated={open && avatarPickerOpen && isSelected}
                />
              </span>
              <span className="text-[9.5px] font-extrabold leading-tight mt-0.5 truncate max-w-full">
                {shortName}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
};

export default AssistantCharacterGallery;

