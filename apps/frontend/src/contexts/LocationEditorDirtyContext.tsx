import React, { createContext, useContext, useMemo, useState } from 'react';

type DirtyApi = {
  dirty: boolean;
  setDirty: (dirty: boolean) => void;
};

const LocationEditorDirtyContext = createContext<DirtyApi>({
  dirty: false,
  setDirty: () => undefined,
});

export function LocationEditorDirtyProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [dirty, setDirty] = useState(false);
  const value = useMemo(() => ({ dirty, setDirty }), [dirty]);
  return (
    <LocationEditorDirtyContext.Provider value={value}>
      {children}
    </LocationEditorDirtyContext.Provider>
  );
}

export function useLocationEditorDirty() {
  return useContext(LocationEditorDirtyContext);
}
