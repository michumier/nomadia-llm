export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      categories: {
        Row: {
          name: string
          owner_id: string
          slug: string
        }
        Insert: {
          name: string
          owner_id: string
          slug: string
        }
        Update: {
          name?: string
          owner_id?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      llm_turns: {
        Row: {
          created_at: string
          id: number
        }
        Insert: {
          created_at?: string
          id?: never
        }
        Update: {
          created_at?: string
          id?: never
        }
        Relationships: []
      }
      profiles: {
        Row: {
          full_name: string
          id: string
          job_title: string | null
          role: string
        }
        Insert: {
          full_name: string
          id: string
          job_title?: string | null
          role: string
        }
        Update: {
          full_name?: string
          id?: string
          job_title?: string | null
          role?: string
        }
        Relationships: []
      }
      ticket_events: {
        Row: {
          actor_id: string | null
          created_at: string
          from_value: string | null
          id: number
          ticket_id: string
          to_value: string | null
          type: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          from_value?: string | null
          id?: never
          ticket_id: string
          to_value?: string | null
          type: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          from_value?: string | null
          id?: never
          ticket_id?: string
          to_value?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ticket_events_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          alt_category: string | null
          attempts: number
          body: string
          category: string | null
          claim_id: string | null
          claimed_at: string | null
          classification: string
          confidence: string | null
          created_at: string
          evidence: string[] | null
          external_id: string | null
          first_failed_at: string | null
          from_email: string
          from_name: string
          id: string
          injection_attempt: boolean | null
          last_error: string | null
          model_category: string | null
          model_run: Json | null
          needs_review: boolean
          next_attempt_at: string | null
          owner_id: string | null
          reason: string | null
          received_at: string
          source: string
          status: string | null
          subject: string
          summary: string | null
          updated_at: string
          urgent: boolean | null
        }
        Insert: {
          alt_category?: string | null
          attempts?: number
          body: string
          category?: string | null
          claim_id?: string | null
          claimed_at?: string | null
          classification?: string
          confidence?: string | null
          created_at?: string
          evidence?: string[] | null
          external_id?: string | null
          first_failed_at?: string | null
          from_email: string
          from_name: string
          id?: string
          injection_attempt?: boolean | null
          last_error?: string | null
          model_category?: string | null
          model_run?: Json | null
          needs_review?: boolean
          next_attempt_at?: string | null
          owner_id?: string | null
          reason?: string | null
          received_at: string
          source: string
          status?: string | null
          subject: string
          summary?: string | null
          updated_at?: string
          urgent?: boolean | null
        }
        Update: {
          alt_category?: string | null
          attempts?: number
          body?: string
          category?: string | null
          claim_id?: string | null
          claimed_at?: string | null
          classification?: string
          confidence?: string | null
          created_at?: string
          evidence?: string[] | null
          external_id?: string | null
          first_failed_at?: string | null
          from_email?: string
          from_name?: string
          id?: string
          injection_attempt?: boolean | null
          last_error?: string | null
          model_category?: string | null
          model_run?: Json | null
          needs_review?: boolean
          next_attempt_at?: string | null
          owner_id?: string | null
          reason?: string | null
          received_at?: string
          source?: string
          status?: string | null
          subject?: string
          summary?: string | null
          updated_at?: string
          urgent?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "tickets_alt_category_fkey"
            columns: ["alt_category"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "tickets_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "tickets_model_category_fkey"
            columns: ["model_category"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "tickets_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      configurar_cola_automatica: {
        Args: { p_secreto: string; p_url: string }
        Returns: undefined
      }
      crear_ticket_manual: {
        Args: {
          p_admin: string
          p_body: string
          p_from_email: string
          p_from_name: string
          p_subject: string
          p_tope_por_minuto: number
        }
        Returns: string
      }
      estado_cola: {
        Args: never
        Returns: {
          clasificados: number
          disponibles: number
          fallidos: number
          pendientes: number
          procesando: number
          reintento_programado: number
          total: number
        }[]
      }
      guardar_clasificacion: {
        Args: {
          p_alternativa?: string
          p_categoria: string
          p_claim_id: string
          p_confianza: string
          p_evidencias: string[]
          p_intento_instruccion: boolean
          p_model_run: Json
          p_motivo: string
          p_resumen: string
          p_ticket: string
          p_urgente: boolean
        }
        Returns: boolean
      }
      importar_correos: {
        Args: { p_lista: Json }
        Returns: {
          id_externo: string
          resultado: string
        }[]
      }
      marcar_fallido: {
        Args: { p_claim_id: string; p_error: string; p_ticket: string }
        Returns: boolean
      }
      mover_ticket: {
        Args: { p_a: string; p_de: string; p_ticket: string }
        Returns: {
          estado: string
          movido: boolean
        }[]
      }
      pedir_turno: { Args: { p_limite: number }; Returns: number }
      preparar_demo: {
        Args: { p_categorias: Json; p_perfiles: Json }
        Returns: undefined
      }
      reclamar_tickets: {
        Args: { p_cuantos: number; p_ticket?: string }
        Returns: {
          attempts: number
          body: string
          claim_id: string
          from_email: string
          from_name: string
          id: string
          received_at: string
          subject: string
        }[]
      }
      reiniciar_demo: {
        Args: { p_borrar_manuales?: boolean; p_lista: Json }
        Returns: {
          id_externo: string
          resultado: string
        }[]
      }
      revisar_categoria: {
        Args: { p_categoria: string; p_de: string; p_ticket: string }
        Returns: {
          aplicado: boolean
          categoria: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

