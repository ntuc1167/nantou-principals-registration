export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      admin_credentials: {
        Row: {
          failed_attempts: number
          id: number
          locked_until: string | null
          password_hash: string
          updated_at: string
        }
        Insert: {
          failed_attempts?: number
          id?: number
          locked_until?: string | null
          password_hash: string
          updated_at?: string
        }
        Update: {
          failed_attempts?: number
          id?: number
          locked_until?: string | null
          password_hash?: string
          updated_at?: string
        }
        Relationships: []
      }
      admin_sessions: {
        Row: {
          created_at: string
          expires_at: string
          token: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          token?: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          token?: string
        }
        Relationships: []
      }
      directory_members: {
        Row: {
          active: boolean
          category: string
          created_at: string
          directory_town: string | null
          email: string | null
          gender: string | null
          id: string
          level: string
          locked_org: boolean
          name: string
          organization: string
          phone: string | null
          source: string
          title: string
          township: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          category: string
          created_at?: string
          directory_town?: string | null
          email?: string | null
          gender?: string | null
          id?: string
          level: string
          locked_org?: boolean
          name?: string
          organization: string
          phone?: string | null
          source: string
          title?: string
          township: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          directory_town?: string | null
          email?: string | null
          gender?: string | null
          id?: string
          level?: string
          locked_org?: boolean
          name?: string
          organization?: string
          phone?: string | null
          source?: string
          title?: string
          township?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_settings: {
        Row: {
          academic_term: string | null
          address: string | null
          contact_email: string | null
          contact_mobile: string | null
          contact_name: string | null
          contact_tel: string | null
          contact_unit: string | null
          coorganizer: string | null
          created_at: string
          deadline: string | null
          event_date_text: string | null
          event_title: string
          executor: string | null
          id: string
          organizer: string | null
          registration_open: boolean
          updated_at: string
          venue: string | null
        }
        Insert: {
          academic_term?: string | null
          address?: string | null
          contact_email?: string | null
          contact_mobile?: string | null
          contact_name?: string | null
          contact_tel?: string | null
          contact_unit?: string | null
          coorganizer?: string | null
          created_at?: string
          deadline?: string | null
          event_date_text?: string | null
          event_title: string
          executor?: string | null
          id?: string
          organizer?: string | null
          registration_open?: boolean
          updated_at?: string
          venue?: string | null
        }
        Update: {
          academic_term?: string | null
          address?: string | null
          contact_email?: string | null
          contact_mobile?: string | null
          contact_name?: string | null
          contact_tel?: string | null
          contact_unit?: string | null
          coorganizer?: string | null
          created_at?: string
          deadline?: string | null
          event_date_text?: string | null
          event_title?: string
          executor?: string | null
          id?: string
          organizer?: string | null
          registration_open?: boolean
          updated_at?: string
          venue?: string | null
        }
        Relationships: []
      }
      registration_drafts: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          owner_user_id: string
          payload: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          expires_at?: string | null
          id?: string
          owner_user_id: string
          payload: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          owner_user_id?: string
          payload?: Json
          updated_at?: string
        }
        Relationships: []
      }
      registrations: {
        Row: {
          created_at: string
          gender: string
          id: string
          meal: string
          member_id: string
          note: string | null
          phone: string
          stay_mode: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          gender: string
          id?: string
          meal: string
          member_id: string
          note?: string | null
          phone: string
          stay_mode: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          gender?: string
          id?: string
          meal?: string
          member_id?: string
          note?: string | null
          phone?: string
          stay_mode?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "registrations_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "directory_members"
            referencedColumns: ["id"]
          },
        ]
      }
      room_assignments: {
        Row: {
          active: boolean
          created_at: string
          cross_gender: boolean
          cross_note: string | null
          id: string
          member_a_id: string
          member_b_id: string
          released_at: string | null
          released_by: string | null
          room_no: number | null
          source: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          cross_gender?: boolean
          cross_note?: string | null
          id?: string
          member_a_id: string
          member_b_id: string
          released_at?: string | null
          released_by?: string | null
          room_no?: number | null
          source: string
        }
        Update: {
          active?: boolean
          created_at?: string
          cross_gender?: boolean
          cross_note?: string | null
          id?: string
          member_a_id?: string
          member_b_id?: string
          released_at?: string | null
          released_by?: string | null
          room_no?: number | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_assignments_member_a_id_fkey"
            columns: ["member_a_id"]
            isOneToOne: false
            referencedRelation: "directory_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_assignments_member_b_id_fkey"
            columns: ["member_b_id"]
            isOneToOne: false
            referencedRelation: "directory_members"
            referencedColumns: ["id"]
          },
        ]
      }
      room_invitations: {
        Row: {
          accept_cross_note: string | null
          cancel_reason: string | null
          created_at: string
          cross_gender: boolean
          expires_at: string | null
          id: string
          inviter_cross_note: string | null
          inviter_member_id: string
          responded_at: string | null
          status: string
          target_member_id: string
          target_registered_at_create: boolean
        }
        Insert: {
          accept_cross_note?: string | null
          cancel_reason?: string | null
          created_at?: string
          cross_gender?: boolean
          expires_at?: string | null
          id?: string
          inviter_cross_note?: string | null
          inviter_member_id: string
          responded_at?: string | null
          status: string
          target_member_id: string
          target_registered_at_create?: boolean
        }
        Update: {
          accept_cross_note?: string | null
          cancel_reason?: string | null
          created_at?: string
          cross_gender?: boolean
          expires_at?: string | null
          id?: string
          inviter_cross_note?: string | null
          inviter_member_id?: string
          responded_at?: string | null
          status?: string
          target_member_id?: string
          target_registered_at_create?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "room_invitations_inviter_member_id_fkey"
            columns: ["inviter_member_id"]
            isOneToOne: false
            referencedRelation: "directory_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_invitations_target_member_id_fkey"
            columns: ["target_member_id"]
            isOneToOne: false
            referencedRelation: "directory_members"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _accept_invitation_core: {
        Args: { p_cross_note: string; p_iv_id: string }
        Returns: Json
      }
      admin_cancel_invitation: {
        Args: { admin_token: string; p_iv_id: string }
        Returns: Json
      }
      admin_commit_auto_pairing: {
        Args: { admin_token: string; pairs: Json }
        Returns: Json
      }
      admin_create_invitation: {
        Args: {
          admin_token: string
          cross_gender: boolean
          cross_note: string
          p_inviter_member_id: string
          p_target_member_id: string
        }
        Returns: Json
      }
      admin_delete_invitation: {
        Args: { admin_token: string; p_iv_id: string }
        Returns: Json
      }
      admin_delete_registration: {
        Args: { admin_token: string; p_member_id: string; p_reg_id: string }
        Returns: Json
      }
      admin_import_directory: {
        Args: {
          admin_token: string
          p_dry_run?: boolean
          replace_mode?: boolean
          rows: Json
        }
        Returns: Json
      }
      admin_list_invitations: { Args: { admin_token: string }; Returns: Json }
      admin_login: { Args: { pw: string }; Returns: Json }
      admin_preview_auto_pairing: {
        Args: { admin_token: string; strategy: string }
        Returns: Json
      }
      admin_save_deadline: {
        Args: { admin_token: string; new_deadline: string }
        Returns: Json
      }
      admin_toggle_registration_open: {
        Args: { admin_token: string }
        Returns: Json
      }
      cancel_room_invitation: {
        Args: { caller_phone: string; p_iv_id: string }
        Returns: Json
      }
      delete_own_registration: {
        Args: { p_member_id: string; phone: string }
        Returns: Json
      }
      get_invitation_notice: { Args: { p_member_id: string }; Returns: Json }
      get_my_invitations: {
        Args: { p_name: string; p_phone: string }
        Returns: Json
      }
      get_pending_invitations_for_member: {
        Args: { p_member_id: string }
        Returns: Json
      }
      is_admin_session_valid: { Args: { token: string }; Returns: boolean }
      respond_room_invitation: {
        Args: {
          action: string
          caller_phone: string
          cross_note?: string
          p_iv_id: string
        }
        Returns: Json
      }
      submit_registration: {
        Args: {
          cross_consent?: boolean
          cross_note?: string
          email: string
          gender: string
          meal: string
          name: string
          p_accept_invitation_id?: string
          p_declared_cross?: boolean
          p_invite_target_id?: string
          p_member_id: string
          p_reject_invitation_ids?: string[]
          phone: string
          stay_mode: string
          title: string
        }
        Returns: Json
      }
      verify_admin_password: { Args: { pw: string }; Returns: boolean }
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
